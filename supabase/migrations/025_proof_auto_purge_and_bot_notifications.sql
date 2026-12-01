-- ============================================================================
-- Migration 025:
--   1. Auto-purge QRIS payment proof image immediately after Admin views it
--      (or approves/rejects) so base64 images never bloat the database.
--   2. Server-side Telegram / Webhook Bot Notifications (via pg_net) for:
--      - New member signup (auth.users trigger)
--      - New Pro QRIS payment submission
--      - Pro subscription activated
--      - Test notification from Admin Console
-- ============================================================================

create extension if not exists pg_net with schema extensions;

-- 1. Allow proof_image_data_url to become NULL after viewed/purged
alter table if exists public.payment_submissions
  alter column proof_image_data_url drop not null;

alter table if exists public.payment_submissions
  add column if not exists proof_viewed_at timestamptz;

-- 2. Admin Bot Notifications Config Table (strictly admin-RPC only)
create table if not exists public.admin_bot_notifications_config (
  id text primary key default 'default',
  is_enabled boolean not null default false,
  telegram_bot_token text not null default '',
  telegram_chat_id text not null default '',
  webhook_url text not null default '',
  notify_new_member boolean not null default true,
  notify_pro_submission boolean not null default true,
  notify_pro_approved boolean not null default true,
  notify_client_review boolean not null default false,
  updated_at timestamptz not null default timezone('utc'::text, now())
);

insert into public.admin_bot_notifications_config (id, is_enabled)
values ('default', false)
on conflict (id) do nothing;

alter table public.admin_bot_notifications_config enable row level security;
alter table public.admin_bot_notifications_config no force row level security;
revoke all on public.admin_bot_notifications_config from public, anon, authenticated;

-- ============================================================================
-- Internal Helper: Dispatch Telegram & Optional Webhook via pg_net (non-blocking)
-- ============================================================================
create or replace function public._dispatch_admin_bot_notification(
  p_event_type text,
  p_title text,
  p_body text
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_cfg record;
  v_should_send boolean := false;
  v_text text;
  v_tg_url text;
begin
  select * into v_cfg
  from public.admin_bot_notifications_config
  where id = 'default';

  if not found or not coalesce(v_cfg.is_enabled, false) then
    return;
  end if;

  if p_event_type = 'test' then
    v_should_send := true;
  elsif p_event_type = 'new_member' then
    v_should_send := coalesce(v_cfg.notify_new_member, true);
  elsif p_event_type = 'pro_submission' then
    v_should_send := coalesce(v_cfg.notify_pro_submission, true);
  elsif p_event_type = 'pro_approved' then
    v_should_send := coalesce(v_cfg.notify_pro_approved, true);
  elsif p_event_type = 'client_review' then
    v_should_send := coalesce(v_cfg.notify_client_review, false);
  end if;

  if not v_should_send then
    return;
  end if;

  v_text := '🔔 ' || coalesce(p_title, 'Notifikasi Cozel') || E'\n\n' || coalesce(p_body, '');

  -- Send to Telegram Bot API if token + chat_id configured
  if trim(coalesce(v_cfg.telegram_bot_token, '')) <> ''
     and trim(coalesce(v_cfg.telegram_chat_id, '')) <> '' then
    v_tg_url := 'https://api.telegram.org/bot' || trim(v_cfg.telegram_bot_token) || '/sendMessage';
    perform net.http_post(
      url := v_tg_url,
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := jsonb_build_object(
        'chat_id', trim(v_cfg.telegram_chat_id),
        'text', v_text
      )
    );
  end if;

  -- Send to optional generic / Discord webhook URL
  if trim(coalesce(v_cfg.webhook_url, '')) <> '' then
    perform net.http_post(
      url := trim(v_cfg.webhook_url),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := jsonb_build_object(
        'content', v_text,
        'event', p_event_type,
        'title', p_title,
        'body', p_body,
        'timestamp', timezone('utc'::text, now())
      )
    );
  end if;
exception when others then
  -- Never block user signup/payment if Telegram/webhook network call fails
  null;
end;
$$;

revoke all on function public._dispatch_admin_bot_notification(text, text, text) from public, anon, authenticated;

-- ============================================================================
-- Trigger: Notify Bot whenever a new user signs up on auth.users
-- ============================================================================
create or replace function public._trg_notify_new_member()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_name text := coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', '-');
begin
  -- Ignore anonymous sessions without email
  if new.email is null or trim(new.email) = '' then
    return new;
  end if;

  perform public._dispatch_admin_bot_notification(
    'new_member',
    'Member Baru Cozel!',
    'Nama: ' || v_name || E'\n' ||
    'Email: ' || new.email || E'\n' ||
    'Waktu: ' || to_char(timezone('Asia/Jakarta', now()), 'DD Mon YYYY HH24:MI') || ' WIB'
  );
  return new;
exception when others then
  return new;
end;
$$;

revoke all on function public._trg_notify_new_member() from public, anon, authenticated;

drop trigger if exists trg_cozel_notify_new_member on auth.users;
create trigger trg_cozel_notify_new_member
  after insert on auth.users
  for each row
  execute function public._trg_notify_new_member();

-- ============================================================================
-- Update Admin Overview RPC: do NOT ship heavy base64 strings on list load;
-- instead return hasProofImage + proofViewedAt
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
        'hasProofImage', (ps.proof_image_data_url is not null and length(trim(ps.proof_image_data_url)) > 0),
        'proofViewedAt', ps.proof_viewed_at,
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
-- NEW ADMIN RPC: View Proof Image ONCE and Immediately Purge from Database
-- ============================================================================
create or replace function public.admin_consume_payment_proof(
  p_token text,
  p_submission_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session record;
  v_img text;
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

  select proof_image_data_url into v_img
  from public.payment_submissions
  where id = trim(coalesce(p_submission_id, ''))
  for update;

  if not found then
    raise exception 'Pengajuan tidak ditemukan.';
  end if;

  -- Immediately purge image from database once viewed
  update public.payment_submissions
  set proof_image_data_url = null,
      proof_viewed_at = coalesce(proof_viewed_at, now_utc),
      updated_at = now_utc
  where id = trim(coalesce(p_submission_id, ''));

  return jsonb_build_object(
    'ok', true,
    'proofImageDataUrl', v_img,
    'viewedAt', now_utc
  );
end;
$$;

-- ============================================================================
-- Update submit_qris_payment_proof to also trigger Bot Notification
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

  perform public._dispatch_admin_bot_notification(
    'pro_submission',
    'Pengajuan Pembayaran Pro QRIS Baru!',
    'Akun: ' || coalesce(v_email, '-') || E'\n' ||
    'Paket: ' || coalesce(p_tier_name, p_tier_id) || E'\n' ||
    'Nominal: Rp ' || to_char(greatest(0, coalesce(p_amount_idr, 0)), 'FM999,999,999') || E'\n' ||
    'Pengirim: ' || trim(p_sender_name) || E'\n' ||
    'Segera cek & approve di Admin -> Pro Package.'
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
-- Update admin_review_payment_submission: also purge proof image + notify bot
-- ============================================================================
create or replace function public.admin_review_payment_submission(
  p_token text,
  p_submission_id text,
  p_decision text,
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

  -- Purge proof image on review as well
  update public.payment_submissions
  set status = p_decision,
      admin_note = nullif(trim(coalesce(p_admin_note, '')), ''),
      proof_image_data_url = null,
      proof_viewed_at = coalesce(proof_viewed_at, now_utc),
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

    perform public._dispatch_admin_bot_notification(
      'pro_approved',
      'Member Pro Baru Aktif!',
      'Akun: ' || coalesce(v_sub.user_email, '-') || E'\n' ||
      'Paket: ' || v_sub.tier_name || E'\n' ||
      'Nominal: Rp ' || to_char(v_sub.amount_idr, 'FM999,999,999')
    );
  end if;

  return jsonb_build_object('ok', true, 'status', p_decision, 'reviewedAt', now_utc);
end;
$$;

-- ============================================================================
-- ADMIN RPCs for Bot Notification Configuration & Testing
-- ============================================================================
create or replace function public.admin_get_bot_config(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session record;
  v_cfg record;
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
  from public.admin_bot_notifications_config
  where id = 'default';

  return jsonb_build_object(
    'isEnabled', coalesce(v_cfg.is_enabled, false),
    'telegramBotToken', coalesce(v_cfg.telegram_bot_token, ''),
    'telegramChatId', coalesce(v_cfg.telegram_chat_id, ''),
    'webhookUrl', coalesce(v_cfg.webhook_url, ''),
    'notifyNewMember', coalesce(v_cfg.notify_new_member, true),
    'notifyProSubmission', coalesce(v_cfg.notify_pro_submission, true),
    'notifyProApproved', coalesce(v_cfg.notify_pro_approved, true),
    'notifyClientReview', coalesce(v_cfg.notify_client_review, false),
    'updatedAt', coalesce(v_cfg.updated_at, now_utc)
  );
end;
$$;

create or replace function public.admin_save_bot_config(
  p_token text,
  p_is_enabled boolean,
  p_telegram_bot_token text,
  p_telegram_chat_id text,
  p_webhook_url text,
  p_notify_new_member boolean,
  p_notify_pro_submission boolean,
  p_notify_pro_approved boolean,
  p_notify_client_review boolean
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

  insert into public.admin_bot_notifications_config (
    id, is_enabled, telegram_bot_token, telegram_chat_id, webhook_url,
    notify_new_member, notify_pro_submission, notify_pro_approved, notify_client_review, updated_at
  )
  values (
    'default',
    coalesce(p_is_enabled, false),
    trim(coalesce(p_telegram_bot_token, '')),
    trim(coalesce(p_telegram_chat_id, '')),
    trim(coalesce(p_webhook_url, '')),
    coalesce(p_notify_new_member, true),
    coalesce(p_notify_pro_submission, true),
    coalesce(p_notify_pro_approved, true),
    coalesce(p_notify_client_review, false),
    now_utc
  )
  on conflict (id) do update set
    is_enabled = excluded.is_enabled,
    telegram_bot_token = excluded.telegram_bot_token,
    telegram_chat_id = excluded.telegram_chat_id,
    webhook_url = excluded.webhook_url,
    notify_new_member = excluded.notify_new_member,
    notify_pro_submission = excluded.notify_pro_submission,
    notify_pro_approved = excluded.notify_pro_approved,
    notify_client_review = excluded.notify_client_review,
    updated_at = excluded.updated_at;

  return jsonb_build_object('ok', true, 'updatedAt', now_utc);
end;
$$;

create or replace function public.admin_send_test_bot_notification(p_token text)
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

  perform public._dispatch_admin_bot_notification(
    'test',
    'Test Notifikasi Bot Cozel Berhasil!',
    'Bot notifikasi Admin sudah terhubung dan siap mengirim laporan member baru & pembayaran Pro QRIS secara real-time.'
  );

  return jsonb_build_object('ok', true, 'sentAt', now_utc);
end;
$$;

grant execute on function public.admin_consume_payment_proof(text, text) to anon, authenticated;
grant execute on function public.admin_get_bot_config(text) to anon, authenticated;
grant execute on function public.admin_save_bot_config(text, boolean, text, text, text, boolean, boolean, boolean, boolean) to anon, authenticated;
grant execute on function public.admin_send_test_bot_notification(text) to anon, authenticated;

notify pgrst, 'reload schema';
