-- ============================================================================
-- Migration 030: Automatic Pro Subscription Duration Accumulation on Renewal
--   - When an active Pro user renews (approved via Admin Panel, Telegram quick
--     approval, or manual Admin grant), new duration_days is added on top of
--     their existing unexpired `expires_at` instead of resetting from `now_utc`.
--   - Preserves `expires_at = null` if existing subscription is already Lifetime.
--   - Returns `accumulated` boolean and `expiresAt` in RPC responses.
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
set search_path = public, net, extensions
as $$
declare
  v_session record;
  v_sub record;
  v_existing_sub record;
  v_has_active_pro boolean := false;
  v_accumulated boolean := false;
  now_utc timestamptz := timezone('utc'::text, now());
  v_expires timestamptz := null;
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
  where id = trim(coalesce(p_submission_id, ''))
  for update;

  if not found then
    raise exception 'Pengajuan pembayaran tidak ditemukan.';
  end if;

  -- Purge proof image & invalidate quick token on review
  update public.payment_submissions
  set status = p_decision,
      admin_note = nullif(trim(coalesce(p_admin_note, '')), ''),
      quick_action_token = null,
      proof_image_data_url = null,
      proof_viewed_at = coalesce(proof_viewed_at, now_utc),
      reviewed_at = now_utc,
      updated_at = now_utc
  where id = v_sub.id;

  if p_decision = 'approved' then
    select tier_id, status, starts_at, expires_at
    into v_existing_sub
    from public.user_subscriptions
    where user_id = v_sub.user_id
    for update;

    v_has_active_pro := found
      and v_existing_sub.status = 'active'
      and coalesce(v_existing_sub.tier_id, 'free') <> 'free'
      and (v_existing_sub.expires_at is null or v_existing_sub.expires_at > now_utc);

    if coalesce(v_sub.duration_days, 0) <= 0
       or (v_has_active_pro and v_existing_sub.expires_at is null) then
      v_expires := null;
      v_accumulated := v_has_active_pro;
    elsif v_has_active_pro and v_existing_sub.expires_at > now_utc then
      v_expires := v_existing_sub.expires_at + make_interval(days => v_sub.duration_days);
      v_accumulated := true;
    else
      v_expires := now_utc + make_interval(days => v_sub.duration_days);
      v_accumulated := false;
    end if;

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
      starts_at = case
        when v_has_active_pro then coalesce(v_existing_sub.starts_at, now_utc)
        else now_utc
      end,
      expires_at = excluded.expires_at,
      granted_by = 'qris_approval',
      notes = excluded.notes,
      updated_at = now_utc;

    perform public._dispatch_admin_bot_notification(
      'pro_approved',
      case when v_accumulated then 'Perpanjangan Pro Diakumulasikan!' else 'Member Pro Baru Aktif!' end,
      'Akun: ' || coalesce(v_sub.user_email, '-') || E'\n' ||
      'Paket: ' || v_sub.tier_name || E'\n' ||
      'Nominal: Rp ' || to_char(v_sub.amount_idr, 'FM999,999,999')
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', p_decision,
    'reviewedAt', now_utc,
    'accumulated', v_accumulated,
    'expiresAt', v_expires
  );
end;
$$;

create or replace function public.admin_quick_review_payment_by_key(
  p_submission_id text,
  p_action_key text,
  p_decision text
)
returns jsonb
language plpgsql
security definer
set search_path = public, net, extensions
as $$
declare
  v_sub record;
  v_existing_sub record;
  v_has_active_pro boolean := false;
  v_accumulated boolean := false;
  now_utc timestamptz := timezone('utc'::text, now());
  v_expires timestamptz := null;
begin
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Aksi tidak valid.';
  end if;

  select * into v_sub
  from public.payment_submissions
  where id = trim(coalesce(p_submission_id, ''))
  for update;

  if not found then
    raise exception 'Pengajuan pembayaran tidak ditemukan.';
  end if;

  if v_sub.quick_action_token is null
     or trim(coalesce(p_action_key, '')) = ''
     or v_sub.quick_action_token <> trim(p_action_key) then
    if v_sub.status <> 'pending' then
      return jsonb_build_object(
        'ok', true,
        'alreadyProcessed', true,
        'status', v_sub.status,
        'userEmail', v_sub.user_email,
        'tierName', v_sub.tier_name,
        'amountIdr', v_sub.amount_idr
      );
    end if;
    raise exception 'Tautan aksi tidak valid atau sudah kedaluwarsa.';
  end if;

  -- Invalidate token & purge base64 proof immediately
  update public.payment_submissions
  set status = p_decision,
      quick_action_token = null,
      proof_image_data_url = null,
      proof_viewed_at = coalesce(proof_viewed_at, now_utc),
      admin_note = case
        when p_decision = 'approved' then 'Disetujui cepat via Telegram Bot'
        else 'Ditolak via Telegram Bot'
      end,
      reviewed_at = now_utc,
      updated_at = now_utc
  where id = v_sub.id;

  if p_decision = 'approved' then
    select tier_id, status, starts_at, expires_at
    into v_existing_sub
    from public.user_subscriptions
    where user_id = v_sub.user_id
    for update;

    v_has_active_pro := found
      and v_existing_sub.status = 'active'
      and coalesce(v_existing_sub.tier_id, 'free') <> 'free'
      and (v_existing_sub.expires_at is null or v_existing_sub.expires_at > now_utc);

    if coalesce(v_sub.duration_days, 0) <= 0
       or (v_has_active_pro and v_existing_sub.expires_at is null) then
      v_expires := null;
      v_accumulated := v_has_active_pro;
    elsif v_has_active_pro and v_existing_sub.expires_at > now_utc then
      v_expires := v_existing_sub.expires_at + make_interval(days => v_sub.duration_days);
      v_accumulated := true;
    else
      v_expires := now_utc + make_interval(days => v_sub.duration_days);
      v_accumulated := false;
    end if;

    insert into public.user_subscriptions (
      user_id, user_email, tier_id, tier_name, status, starts_at, expires_at, granted_by, notes, updated_at
    )
    values (
      v_sub.user_id, v_sub.user_email, v_sub.tier_id, v_sub.tier_name,
      'active', now_utc, v_expires, 'telegram_quick_approval',
      'Approved via Telegram #' || v_sub.id,
      now_utc
    )
    on conflict (user_id) do update set
      user_email = excluded.user_email,
      tier_id = excluded.tier_id,
      tier_name = excluded.tier_name,
      status = 'active',
      starts_at = case
        when v_has_active_pro then coalesce(v_existing_sub.starts_at, now_utc)
        else now_utc
      end,
      expires_at = excluded.expires_at,
      granted_by = 'telegram_quick_approval',
      notes = excluded.notes,
      updated_at = now_utc;

    perform public._dispatch_admin_bot_notification(
      'pro_approved',
      case when v_accumulated then '✅ Perpanjangan Pro Diakumulasikan!' else '✅ Pembayaran Disetujui & Pro Aktif!' end,
      'Akun: ' || coalesce(v_sub.user_email, '-') || E'\n' ||
      'Paket: ' || v_sub.tier_name || E'\n' ||
      'Nominal: Rp ' || to_char(v_sub.amount_idr, 'FM999,999,999')
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'alreadyProcessed', false,
    'status', p_decision,
    'userEmail', v_sub.user_email,
    'tierName', v_sub.tier_name,
    'amountIdr', v_sub.amount_idr,
    'proofStoragePath', v_sub.proof_storage_path,
    'accumulated', v_accumulated,
    'expiresAt', v_expires
  );
end;
$$;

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
  v_existing_sub record;
  v_has_active_pro boolean := false;
  v_accumulated boolean := false;
  now_utc timestamptz := timezone('utc'::text, now());
  v_expires timestamptz := null;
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

  select tier_id, status, starts_at, expires_at
  into v_existing_sub
  from public.user_subscriptions
  where user_id = v_user.id
  for update;

  v_has_active_pro := found
    and v_existing_sub.status = 'active'
    and coalesce(v_existing_sub.tier_id, 'free') <> 'free'
    and (v_existing_sub.expires_at is null or v_existing_sub.expires_at > now_utc);

  if coalesce(p_duration_days, 0) = 0
     or (v_has_active_pro and v_existing_sub.expires_at is null) then
    v_expires := null;
    v_accumulated := v_has_active_pro;
  elsif v_has_active_pro and v_existing_sub.expires_at > now_utc then
    v_expires := v_existing_sub.expires_at + make_interval(days => p_duration_days);
    v_accumulated := true;
  else
    v_expires := now_utc + make_interval(days => p_duration_days);
    v_accumulated := false;
  end if;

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
    starts_at = case
      when v_has_active_pro then coalesce(v_existing_sub.starts_at, now_utc)
      else now_utc
    end,
    expires_at = excluded.expires_at,
    granted_by = 'admin_manual',
    notes = excluded.notes,
    updated_at = now_utc;

  return jsonb_build_object(
    'ok', true,
    'userId', v_user.id,
    'status', 'active',
    'accumulated', v_accumulated,
    'expiresAt', v_expires
  );
end;
$$;

grant execute on function public.admin_review_payment_submission(text, text, text, text) to anon, authenticated;
grant execute on function public.admin_quick_review_payment_by_key(text, text, text) to anon, authenticated;
grant execute on function public.admin_grant_user_subscription_by_email(text, text, text, text, integer, text) to anon, authenticated;
notify pgrst, 'reload schema';
