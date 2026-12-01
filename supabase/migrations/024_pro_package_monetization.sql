-- ============================================================================
-- Migration 024: Pro Package Monetization, QRIS Manual Approval & Quota Guards
-- Security model:
--   - All 4 tables have RLS enabled and ALL direct table privileges REVOKED
--     from `public`, `anon`, and `authenticated`.
--   - Regular users CANNOT directly INSERT/UPDATE/DELETE subscriptions,
--     monetization config, payment approval statuses, or usage counters.
--   - All reads/writes go strictly through SECURITY DEFINER RPCs:
--       * User RPCs bind strictly to `auth.uid()`.
--       * Admin RPCs verify `p_token` against active `public.admin_sessions`.
-- ============================================================================

-- 1. Global Monetization Config (singleton row id = 'default')
create table if not exists public.app_monetization_config (
  id text primary key default 'default',
  is_enabled boolean not null default false,
  qris_image_data_url text,
  qris_merchant_name text not null default 'Cozel Studio',
  payment_instructions text not null default 'Scan QRIS di atas sesuai nominal paket (termasuk kode unik), lalu upload bukti transfer agar admin segera mengaktifkan akses Pro kamu.',
  whatsapp_contact text not null default '',
  packages jsonb not null default '[
    {
      "id": "free",
      "name": "Free",
      "tagline": "Untuk mencoba alur dasar Cozel",
      "priceIdr": 0,
      "durationDays": 0,
      "badge": "Gratis",
      "highlights": [
        "Cozel Assistant maks. 100 pesan (cooldown 5 jam)",
        "Maksimal 1 API Key terhubung",
        "Generate Threads & LinkedIn maks. 10x",
        "Content Ideation maks. 2x (5x cabang/ideation)",
        "Maksimal 3 tema Carousel & 5 deck/hari",
        "Maksimal 2 Brand Workspace"
      ]
    },
    {
      "id": "pro_monthly",
      "name": "Pro Bulanan",
      "tagline": "Buka seluruh fitur produksi & klien selama 30 hari",
      "priceIdr": 99000,
      "durationDays": 30,
      "badge": "Paling Populer",
      "highlights": [
        "Cozel Assistant tanpa batas harian",
        "Multi API Key & Unlimited Brand Switcher",
        "Unlimited Generate Threads, LinkedIn & Live View",
        "Unlimited Ideation, Multi-Platform, CSV, Phasing & Timeline",
        "Semua tema Carousel + Export Canva / PPT + Edit Bantu",
        "Unlimited Deck, Client Review, Content Plan, Inbox, Reels PDF, Teleprompter & Analytics"
      ]
    },
    {
      "id": "pro_quarterly",
      "name": "Pro 3 Bulan",
      "tagline": "Lebih hemat untuk kreator & agensi aktif (90 hari)",
      "priceIdr": 249000,
      "durationDays": 90,
      "badge": "Hemat 16%",
      "highlights": [
        "Semua benefit Pro Bulanan selama 90 hari penuh",
        "Prioritas verifikasi & dukungan update fitur baru",
        "Cocok untuk tim konten & agensi multi-klien"
      ]
    }
  ]'::jsonb,
  updated_at timestamptz not null default timezone('utc'::text, now())
);

-- Seed default singleton row if missing
insert into public.app_monetization_config (id, is_enabled)
values ('default', false)
on conflict (id) do nothing;

-- 2. User Subscriptions (server-authoritative, 1 row per user)
create table if not exists public.user_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  user_email text,
  tier_id text not null default 'free',
  tier_name text not null default 'Free',
  status text not null default 'active' check (status in ('active', 'expired', 'revoked')),
  starts_at timestamptz not null default timezone('utc'::text, now()),
  expires_at timestamptz, -- NULL means lifetime when tier_id != 'free'
  granted_by text not null default 'system',
  notes text,
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_user_subscriptions_status
  on public.user_subscriptions(status, expires_at);

-- 3. Manual QRIS Payment Submissions
create table if not exists public.payment_submissions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  user_email text,
  user_name text,
  tier_id text not null,
  tier_name text not null,
  amount_idr integer not null check (amount_idr >= 0),
  unique_code integer not null default 0,
  duration_days integer not null default 30,
  sender_name text not null,
  proof_image_data_url text not null,
  notes text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text,
  reviewed_at timestamptz,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_payment_submissions_user
  on public.payment_submissions(user_id, created_at desc);

create index if not exists idx_payment_submissions_status
  on public.payment_submissions(status, created_at desc);

-- 4. Server-Side Usage Counters (tamper-proof Free tier limits)
create table if not exists public.user_usage_counters (
  user_id uuid not null references auth.users(id) on delete cascade,
  counter_key text not null,
  used_count integer not null default 0 check (used_count >= 0),
  window_started_at timestamptz not null default timezone('utc'::text, now()),
  cooldown_until timestamptz,
  updated_at timestamptz not null default timezone('utc'::text, now()),
  primary key (user_id, counter_key)
);

-- STRICT LOCKDOWN: Revoke all direct table access from anon/authenticated
alter table public.app_monetization_config enable row level security;
alter table public.app_monetization_config no force row level security;
revoke all on public.app_monetization_config from public, anon, authenticated;

alter table public.user_subscriptions enable row level security;
alter table public.user_subscriptions no force row level security;
revoke all on public.user_subscriptions from public, anon, authenticated;

alter table public.payment_submissions enable row level security;
alter table public.payment_submissions no force row level security;
revoke all on public.payment_submissions from public, anon, authenticated;

alter table public.user_usage_counters enable row level security;
alter table public.user_usage_counters no force row level security;
revoke all on public.user_usage_counters from public, anon, authenticated;

-- ============================================================================
-- Helper: Check if a user currently has active paid/Pro access (internal)
-- ============================================================================
create or replace function public._is_user_pro_active(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_mon_enabled boolean := false;
  v_sub record;
  now_utc timestamptz := timezone('utc'::text, now());
begin
  select is_enabled into v_mon_enabled
  from public.app_monetization_config
  where id = 'default';

  -- When monetization mode is OFF, everyone has full Pro access
  if not coalesce(v_mon_enabled, false) then
    return true;
  end if;

  if p_user_id is null then
    return false;
  end if;

  select tier_id, status, expires_at into v_sub
  from public.user_subscriptions
  where user_id = p_user_id;

  if not found then
    return false;
  end if;

  if v_sub.status <> 'active' or lower(coalesce(v_sub.tier_id, 'free')) = 'free' then
    return false;
  end if;

  if v_sub.expires_at is not null and v_sub.expires_at <= now_utc then
    update public.user_subscriptions
    set status = 'expired', updated_at = now_utc
    where user_id = p_user_id;
    return false;
  end if;

  return true;
end;
$$;

revoke all on function public._is_user_pro_active(uuid) from public, anon, authenticated;

-- ============================================================================
-- USER RPC 1: Get monetization config + current user's subscription & usage
-- ============================================================================
create or replace function public.get_my_monetization_state()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_cfg record;
  v_sub record;
  v_is_pro boolean := false;
  v_counters jsonb := '{}'::jsonb;
  v_latest_submission jsonb := null;
  now_utc timestamptz := timezone('utc'::text, now());
begin
  select * into v_cfg
  from public.app_monetization_config
  where id = 'default';

  if v_uid is not null then
    v_is_pro := public._is_user_pro_active(v_uid);

    select * into v_sub
    from public.user_subscriptions
    where user_id = v_uid;

    select coalesce(
      jsonb_object_agg(
        counter_key,
        jsonb_build_object(
          'usedCount', used_count,
          'windowStartedAt', window_started_at,
          'cooldownUntil', cooldown_until
        )
      ),
      '{}'::jsonb
    )
    into v_counters
    from public.user_usage_counters
    where user_id = v_uid;

    select jsonb_build_object(
      'id', id,
      'tierId', tier_id,
      'tierName', tier_name,
      'amountIdr', amount_idr,
      'uniqueCode', unique_code,
      'durationDays', duration_days,
      'senderName', sender_name,
      'status', status,
      'adminNote', admin_note,
      'reviewedAt', reviewed_at,
      'createdAt', created_at
    )
    into v_latest_submission
    from public.payment_submissions
    where user_id = v_uid
    order by created_at desc
    limit 1;
  else
    v_is_pro := not coalesce(v_cfg.is_enabled, false);
  end if;

  return jsonb_build_object(
    'config', jsonb_build_object(
      'isEnabled', coalesce(v_cfg.is_enabled, false),
      'qrisImageDataUrl', v_cfg.qris_image_data_url,
      'qrisMerchantName', coalesce(v_cfg.qris_merchant_name, 'Cozel Studio'),
      'paymentInstructions', coalesce(v_cfg.payment_instructions, ''),
      'whatsappContact', coalesce(v_cfg.whatsapp_contact, ''),
      'packages', coalesce(v_cfg.packages, '[]'::jsonb),
      'updatedAt', coalesce(v_cfg.updated_at, now_utc)
    ),
    'subscription', case
      when v_sub.user_id is not null then jsonb_build_object(
        'tierId', v_sub.tier_id,
        'tierName', v_sub.tier_name,
        'status', v_sub.status,
        'startsAt', v_sub.starts_at,
        'expiresAt', v_sub.expires_at,
        'updatedAt', v_sub.updated_at
      )
      else jsonb_build_object(
        'tierId', 'free',
        'tierName', 'Free',
        'status', 'active',
        'startsAt', now_utc,
        'expiresAt', null,
        'updatedAt', now_utc
      )
    end,
    'isProActive', v_is_pro,
    'counters', v_counters,
    'latestSubmission', v_latest_submission
  );
end;
$$;

-- ============================================================================
-- USER RPC 2: Atomic Server-Side Quota Consumption (Tamper-Proof)
--   p_cooldown_hours = 0  -> lifetime/hard limit (never resets on free tier)
--   p_cooldown_hours > 0  -> when limit reached, locks for p_cooldown_hours,
--                            then resets counter to 0 once cooldown passes
-- ============================================================================
create or replace function public.consume_user_quota(
  p_counter_key text,
  p_limit integer,
  p_cooldown_hours integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_key text := trim(coalesce(p_counter_key, ''));
  v_row record;
  now_utc timestamptz := timezone('utc'::text, now());
  v_next_count integer;
  v_cooldown timestamptz;
begin
  if v_key = '' or p_limit <= 0 then
    return jsonb_build_object('allowed', true, 'isPro', true, 'usedCount', 0, 'limit', p_limit);
  end if;

  if public._is_user_pro_active(v_uid) then
    return jsonb_build_object('allowed', true, 'isPro', true, 'usedCount', 0, 'limit', p_limit);
  end if;

  if v_uid is null then
    return jsonb_build_object(
      'allowed', false,
      'isPro', false,
      'reason', 'auth_required',
      'usedCount', p_limit,
      'limit', p_limit
    );
  end if;

  select * into v_row
  from public.user_usage_counters
  where user_id = v_uid and counter_key = v_key
  for update;

  if not found then
    v_next_count := 1;
    v_cooldown := case
      when v_next_count >= p_limit and p_cooldown_hours > 0
      then now_utc + make_interval(hours => p_cooldown_hours)
      else null
    end;

    insert into public.user_usage_counters (
      user_id, counter_key, used_count, window_started_at, cooldown_until, updated_at
    )
    values (v_uid, v_key, v_next_count, now_utc, v_cooldown, now_utc);

    return jsonb_build_object(
      'allowed', true,
      'isPro', false,
      'usedCount', v_next_count,
      'limit', p_limit,
      'remaining', greatest(0, p_limit - v_next_count),
      'cooldownUntil', v_cooldown
    );
  end if;

  -- If cooldown was set and has now passed, reset window cleanly
  if p_cooldown_hours > 0 and v_row.cooldown_until is not null and v_row.cooldown_until <= now_utc then
    v_next_count := 1;
    v_cooldown := case
      when v_next_count >= p_limit
      then now_utc + make_interval(hours => p_cooldown_hours)
      else null
    end;

    update public.user_usage_counters
    set used_count = v_next_count,
        window_started_at = now_utc,
        cooldown_until = v_cooldown,
        updated_at = now_utc
    where user_id = v_uid and counter_key = v_key;

    return jsonb_build_object(
      'allowed', true,
      'isPro', false,
      'usedCount', v_next_count,
      'limit', p_limit,
      'remaining', greatest(0, p_limit - v_next_count),
      'cooldownUntil', v_cooldown
    );
  end if;

  -- Still in cooldown or reached hard limit
  if v_row.used_count >= p_limit then
    if p_cooldown_hours > 0 and v_row.cooldown_until is null then
      v_cooldown := now_utc + make_interval(hours => p_cooldown_hours);
      update public.user_usage_counters
      set cooldown_until = v_cooldown, updated_at = now_utc
      where user_id = v_uid and counter_key = v_key;
    else
      v_cooldown := v_row.cooldown_until;
    end if;

    return jsonb_build_object(
      'allowed', false,
      'isPro', false,
      'reason', 'limit_reached',
      'usedCount', v_row.used_count,
      'limit', p_limit,
      'remaining', 0,
      'cooldownUntil', v_cooldown
    );
  end if;

  v_next_count := v_row.used_count + 1;
  v_cooldown := case
    when v_next_count >= p_limit and p_cooldown_hours > 0
    then now_utc + make_interval(hours => p_cooldown_hours)
    else v_row.cooldown_until
  end;

  update public.user_usage_counters
  set used_count = v_next_count,
      cooldown_until = v_cooldown,
      updated_at = now_utc
  where user_id = v_uid and counter_key = v_key;

  return jsonb_build_object(
    'allowed', true,
    'isPro', false,
    'usedCount', v_next_count,
    'limit', p_limit,
    'remaining', greatest(0, p_limit - v_next_count),
    'cooldownUntil', v_cooldown
  );
end;
$$;

-- ============================================================================
-- USER RPC 3: Submit Manual QRIS Payment Proof (always forces status='pending')
-- ============================================================================
create or replace function public.submit_qris_payment_proof(
  p_tier_id text,
  p_tier_name text,
  p_amount_idr integer,
  p_unique_code integer,
  p_duration_days integer,
  p_sender_name text,
  p_proof_image_data_url text,
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_user_name text;
  v_id text := 'pay_' || replace(gen_random_uuid()::text, '-', '');
  now_utc timestamptz := timezone('utc'::text, now());
begin
  if v_uid is null then
    raise exception 'Silakan login terlebih dahulu untuk mengirim bukti pembayaran.';
  end if;

  if trim(coalesce(p_sender_name, '')) = '' then
    raise exception 'Nama pengirim wajib diisi.';
  end if;

  if trim(coalesce(p_proof_image_data_url, '')) = '' then
    raise exception 'Bukti transfer QRIS wajib diunggah.';
  end if;

  select email, coalesce(raw_user_meta_data->>'full_name', raw_user_meta_data->>'name', email)
  into v_email, v_user_name
  from auth.users
  where id = v_uid;

  insert into public.payment_submissions (
    id, user_id, user_email, user_name,
    tier_id, tier_name, amount_idr, unique_code, duration_days,
    sender_name, proof_image_data_url, notes,
    status, created_at, updated_at
  )
  values (
    v_id, v_uid, v_email, v_user_name,
    trim(p_tier_id), trim(coalesce(p_tier_name, p_tier_id)),
    greatest(0, coalesce(p_amount_idr, 0)),
    greatest(0, coalesce(p_unique_code, 0)),
    greatest(0, coalesce(p_duration_days, 30)),
    trim(p_sender_name),
    p_proof_image_data_url,
    nullif(trim(coalesce(p_notes, '')), ''),
    'pending',
    now_utc, now_utc
  );

  return jsonb_build_object(
    'ok', true,
    'id', v_id,
    'status', 'pending',
    'createdAt', now_utc
  );
end;
$$;

-- ============================================================================
-- ADMIN RPC 1: Save Monetization Config (Toggle ON/OFF, QRIS, Packages)
-- ============================================================================
create or replace function public.admin_save_monetization_config(
  p_token text,
  p_is_enabled boolean,
  p_qris_image_data_url text,
  p_qris_merchant_name text,
  p_payment_instructions text,
  p_whatsapp_contact text,
  p_packages jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session record;
  now_utc timestamptz := timezone('utc'::text, now());
begin
  select token into v_session
  from public.admin_sessions
  where token = trim(coalesce(p_token, ''))
    and expires_at > now_utc
  limit 1;

  if not found then
    raise exception 'Unauthorized admin session';
  end if;

  insert into public.app_monetization_config (
    id, is_enabled, qris_image_data_url, qris_merchant_name,
    payment_instructions, whatsapp_contact, packages, updated_at
  )
  values (
    'default',
    coalesce(p_is_enabled, false),
    nullif(trim(coalesce(p_qris_image_data_url, '')), ''),
    coalesce(nullif(trim(p_qris_merchant_name), ''), 'Cozel Studio'),
    coalesce(trim(p_payment_instructions), ''),
    coalesce(trim(p_whatsapp_contact), ''),
    coalesce(p_packages, '[]'::jsonb),
    now_utc
  )
  on conflict (id) do update set
    is_enabled = excluded.is_enabled,
    qris_image_data_url = excluded.qris_image_data_url,
    qris_merchant_name = excluded.qris_merchant_name,
    payment_instructions = excluded.payment_instructions,
    whatsapp_contact = excluded.whatsapp_contact,
    packages = excluded.packages,
    updated_at = excluded.updated_at;

  return jsonb_build_object('ok', true, 'updatedAt', now_utc);
end;
$$;

-- ============================================================================
-- ADMIN RPC 2: List Dashboard Data (Config + Submissions + Active Subscriptions)
-- ============================================================================
create or replace function public.admin_get_monetization_overview(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session record;
  v_cfg record;
  v_submissions jsonb := '[]'::jsonb;
  v_subscriptions jsonb := '[]'::jsonb;
  now_utc timestamptz := timezone('utc'::text, now());
begin
  select token into v_session
  from public.admin_sessions
  where token = trim(coalesce(p_token, ''))
    and expires_at > now_utc
  limit 1;

  if not found then
    raise exception 'Unauthorized admin session';
  end if;

  select * into v_cfg
  from public.app_monetization_config
  where id = 'default';

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', ps.id,
        'userId', ps.user_id,
        'userEmail', ps.user_email,
        'userName', ps.user_name,
        'tierId', ps.tier_id,
        'tierName', ps.tier_name,
        'amountIdr', ps.amount_idr,
        'uniqueCode', ps.unique_code,
        'durationDays', ps.duration_days,
        'senderName', ps.sender_name,
        'proofImageDataUrl', ps.proof_image_data_url,
        'notes', ps.notes,
        'status', ps.status,
        'adminNote', ps.admin_note,
        'reviewedAt', ps.reviewed_at,
        'createdAt', ps.created_at
      )
      order by
        case when ps.status = 'pending' then 0 else 1 end,
        ps.created_at desc
    ),
    '[]'::jsonb
  )
  into v_submissions
  from public.payment_submissions ps;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'userId', us.user_id,
        'userEmail', coalesce(us.user_email, u.email),
        'tierId', us.tier_id,
        'tierName', us.tier_name,
        'status', us.status,
        'startsAt', us.starts_at,
        'expiresAt', us.expires_at,
        'grantedBy', us.granted_by,
        'notes', us.notes,
        'updatedAt', us.updated_at
      )
      order by us.updated_at desc
    ),
    '[]'::jsonb
  )
  into v_subscriptions
  from public.user_subscriptions us
  left join auth.users u on u.id = us.user_id;

  return jsonb_build_object(
    'config', jsonb_build_object(
      'isEnabled', coalesce(v_cfg.is_enabled, false),
      'qrisImageDataUrl', v_cfg.qris_image_data_url,
      'qrisMerchantName', coalesce(v_cfg.qris_merchant_name, 'Cozel Studio'),
      'paymentInstructions', coalesce(v_cfg.payment_instructions, ''),
      'whatsappContact', coalesce(v_cfg.whatsapp_contact, ''),
      'packages', coalesce(v_cfg.packages, '[]'::jsonb),
      'updatedAt', coalesce(v_cfg.updated_at, now_utc)
    ),
    'submissions', v_submissions,
    'subscriptions', v_subscriptions
  );
end;
$$;

-- ============================================================================
-- ADMIN RPC 3: Approve or Reject QRIS Payment Submission
-- ============================================================================
create or replace function public.admin_review_payment_submission(
  p_token text,
  p_submission_id text,
  p_decision text, -- 'approved' | 'rejected'
  p_admin_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session record;
  v_sub record;
  now_utc timestamptz := timezone('utc'::text, now());
  v_expires timestamptz;
begin
  select token into v_session
  from public.admin_sessions
  where token = trim(coalesce(p_token, ''))
    and expires_at > now_utc
  limit 1;

  if not found then
    raise exception 'Unauthorized admin session';
  end if;

  if p_decision not in ('approved', 'rejected') then
    raise exception 'Keputusan tidak valid.';
  end if;

  select * into v_sub
  from public.payment_submissions
  where id = trim(coalesce(p_submission_id, ''));

  if not found then
    raise exception 'Pengajuan pembayaran tidak ditemukan.';
  end if;

  update public.payment_submissions
  set status = p_decision,
      admin_note = nullif(trim(coalesce(p_admin_note, '')), ''),
      reviewed_at = now_utc,
      updated_at = now_utc
  where id = v_sub.id;

  if p_decision = 'approved' then
    v_expires := case
      when coalesce(v_sub.duration_days, 0) <= 0 then null
      else now_utc + make_interval(days => v_sub.duration_days)
    end;

    insert into public.user_subscriptions (
      user_id, user_email, tier_id, tier_name, status, starts_at, expires_at, granted_by, notes, updated_at
    )
    values (
      v_sub.user_id, v_sub.user_email, v_sub.tier_id, v_sub.tier_name,
      'active', now_utc, v_expires, 'qris_approval',
      coalesce(nullif(trim(coalesce(p_admin_note, '')), ''), 'Approved via QRIS #' || v_sub.id),
      now_utc
    )
    on conflict (user_id) do update set
      user_email = excluded.user_email,
      tier_id = excluded.tier_id,
      tier_name = excluded.tier_name,
      status = 'active',
      starts_at = now_utc,
      expires_at = excluded.expires_at,
      granted_by = 'qris_approval',
      notes = excluded.notes,
      updated_at = now_utc;
  end if;

  return jsonb_build_object('ok', true, 'status', p_decision, 'reviewedAt', now_utc);
end;
$$;

-- ============================================================================
-- ADMIN RPC 4: Manual Grant or Revoke Pro Access by User Email
-- ============================================================================
create or replace function public.admin_grant_user_subscription_by_email(
  p_token text,
  p_email text,
  p_tier_id text,
  p_tier_name text,
  p_duration_days integer default 30, -- 0 = lifetime, -1 = revoke to free
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session record;
  v_user record;
  now_utc timestamptz := timezone('utc'::text, now());
  v_expires timestamptz;
begin
  select token into v_session
  from public.admin_sessions
  where token = trim(coalesce(p_token, ''))
    and expires_at > now_utc
  limit 1;

  if not found then
    raise exception 'Unauthorized admin session';
  end if;

  select id, email into v_user
  from auth.users
  where lower(email) = lower(trim(coalesce(p_email, '')))
  limit 1;

  if not found then
    raise exception 'Akun dengan email % belum terdaftar di Cozel.', trim(coalesce(p_email, ''));
  end if;

  if p_duration_days < 0 or lower(coalesce(p_tier_id, 'free')) = 'free' then
    insert into public.user_subscriptions (
      user_id, user_email, tier_id, tier_name, status, starts_at, expires_at, granted_by, notes, updated_at
    )
    values (
      v_user.id, v_user.email, 'free', 'Free', 'revoked', now_utc, now_utc, 'admin_manual',
      nullif(trim(coalesce(p_notes, '')), ''), now_utc
    )
    on conflict (user_id) do update set
      tier_id = 'free',
      tier_name = 'Free',
      status = 'revoked',
      expires_at = now_utc,
      granted_by = 'admin_manual',
      notes = excluded.notes,
      updated_at = now_utc;

    return jsonb_build_object('ok', true, 'userId', v_user.id, 'status', 'revoked');
  end if;

  v_expires := case
    when coalesce(p_duration_days, 0) = 0 then null
    else now_utc + make_interval(days => p_duration_days)
  end;

  insert into public.user_subscriptions (
    user_id, user_email, tier_id, tier_name, status, starts_at, expires_at, granted_by, notes, updated_at
  )
  values (
    v_user.id, v_user.email, trim(p_tier_id), trim(coalesce(p_tier_name, p_tier_id)),
    'active', now_utc, v_expires, 'admin_manual',
    nullif(trim(coalesce(p_notes, '')), ''), now_utc
  )
  on conflict (user_id) do update set
    user_email = excluded.user_email,
    tier_id = excluded.tier_id,
    tier_name = excluded.tier_name,
    status = 'active',
    starts_at = now_utc,
    expires_at = excluded.expires_at,
    granted_by = 'admin_manual',
    notes = excluded.notes,
    updated_at = now_utc;

  return jsonb_build_object('ok', true, 'userId', v_user.id, 'status', 'active', 'expiresAt', v_expires);
end;
$$;

-- Grants for RPC execution
grant execute on function public.get_my_monetization_state() to anon, authenticated;
grant execute on function public.consume_user_quota(text, integer, integer) to authenticated;
grant execute on function public.submit_qris_payment_proof(text, text, integer, integer, integer, text, text, text) to authenticated;
grant execute on function public.admin_save_monetization_config(text, boolean, text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.admin_get_monetization_overview(text) to anon, authenticated;
grant execute on function public.admin_review_payment_submission(text, text, text, text) to anon, authenticated;
grant execute on function public.admin_grant_user_subscription_by_email(text, text, text, text, integer, text) to anon, authenticated;

notify pgrst, 'reload schema';
