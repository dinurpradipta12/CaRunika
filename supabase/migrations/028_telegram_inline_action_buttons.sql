-- ============================================================================
-- Migration 028: Telegram Inline Keyboard Buttons (Approve / Reject / Admin)
--   - Adds one-time `quick_action_token` on `payment_submissions`
--   - Attaches Telegram `reply_markup.inline_keyboard` to payment notifications
--   - Adds `admin_quick_review_payment_by_key` RPC (one-time token, auto-invalidated)
-- ============================================================================

alter table if exists public.payment_submissions
  add column if not exists quick_action_token text;

drop function if exists public._dispatch_admin_bot_notification(text, text, text, text);
drop function if exists public._dispatch_admin_bot_notification(text, text, text, text, jsonb);

create or replace function public._dispatch_admin_bot_notification(
  p_event_type text,
  p_title text,
  p_body text,
  p_photo_url text default null,
  p_reply_markup jsonb default null
)
returns bigint
language plpgsql
security definer
set search_path = public, net, extensions
as $$
declare
  v_cfg record;
  v_should_send boolean := false;
  v_text text;
  v_tg_url text;
  v_payload jsonb;
  v_req_id bigint := null;
  v_clean_photo text := trim(coalesce(p_photo_url, ''));
begin
  select * into v_cfg
  from public.admin_bot_notifications_config
  where id = 'default';

  if not found or not coalesce(v_cfg.is_enabled, false) then
    return null;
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
    return null;
  end if;

  v_text := '🔔 ' || coalesce(p_title, 'Notifikasi Cozel') || E'\n\n' || coalesce(p_body, '');

  if trim(coalesce(v_cfg.telegram_bot_token, '')) <> ''
     and trim(coalesce(v_cfg.telegram_chat_id, '')) <> '' then
    if v_clean_photo ~* '^https?://' then
      v_tg_url := 'https://api.telegram.org/bot' || trim(v_cfg.telegram_bot_token) || '/sendPhoto';
      v_payload := jsonb_build_object(
        'chat_id', trim(v_cfg.telegram_chat_id),
        'photo', v_clean_photo,
        'caption', left(v_text, 1020)
      );
    else
      v_tg_url := 'https://api.telegram.org/bot' || trim(v_cfg.telegram_bot_token) || '/sendMessage';
      v_payload := jsonb_build_object(
        'chat_id', trim(v_cfg.telegram_chat_id),
        'text', v_text
      );
    end if;

    if p_reply_markup is not null then
      v_payload := v_payload || jsonb_build_object('reply_markup', p_reply_markup);
    end if;

    select net.http_post(
      url := v_tg_url,
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := v_payload
    ) into v_req_id;
  end if;

  return v_req_id;
exception when others then
  if p_event_type = 'test' then
    raise;
  end if;
  return null;
end;
$$;

revoke all on function public._dispatch_admin_bot_notification(text, text, text, text, jsonb) from public, anon, authenticated;

drop function if exists public.submit_qris_payment_proof(text, text, integer, integer, integer, text, text, text, text, text);
drop function if exists public.submit_qris_payment_proof(text, text, integer, integer, integer, text, text, text, text, text, text);

create or replace function public.submit_qris_payment_proof(
  p_tier_id text,
  p_tier_name text,
  p_amount_idr integer,
  p_unique_code integer,
  p_duration_days integer,
  p_sender_name text,
  p_proof_image_data_url text,
  p_notes text default '',
  p_proof_public_url text default '',
  p_proof_storage_path text default '',
  p_app_origin text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, net, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_user_name text;
  v_id text := 'pay_' || replace(gen_random_uuid()::text, '-', '');
  v_action_key text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_origin text := case
    when rtrim(trim(coalesce(p_app_origin, '')), '/') ~* '^https://'
    then rtrim(trim(coalesce(p_app_origin, '')), '/')
    else 'https://cozel.app'
  end;
  v_markup jsonb := null;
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
    sender_name, proof_image_data_url, proof_storage_path, quick_action_token, notes,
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
    nullif(trim(coalesce(p_proof_storage_path, '')), ''),
    v_action_key,
    nullif(trim(coalesce(p_notes, '')), ''),
    'pending',
    now_utc, now_utc
  );

  -- Build Telegram inline keyboard buttons when app origin is a public HTTPS URL
  if v_origin ~* '^https://' then
    v_markup := jsonb_build_object(
      'inline_keyboard', jsonb_build_array(
        jsonb_build_array(
          jsonb_build_object(
            'text', '✅ Approve & Aktifkan Pro',
            'url', v_origin || '/admin/quick-review?id=' || v_id || '&action=approved&key=' || v_action_key
          ),
          jsonb_build_object(
            'text', '❌ Tolak Pembayaran',
            'url', v_origin || '/admin/quick-review?id=' || v_id || '&action=rejected&key=' || v_action_key
          )
        ),
        jsonb_build_array(
          jsonb_build_object(
            'text', '📋 Buka Panel Admin Pro',
            'url', v_origin || '/admin?tab=pro-package'
          )
        )
      )
    );
  end if;

  perform public._dispatch_admin_bot_notification(
    'pro_submission',
    'Pengajuan Pembayaran Pro QRIS Baru!',
    'Akun: ' || coalesce(v_email, '-') || E'\n' ||
    'Paket: ' || coalesce(p_tier_name, p_tier_id) || E'\n' ||
    'Nominal: Rp ' || to_char(greatest(0, coalesce(p_amount_idr, 0)), 'FM999,999,999') || E'\n' ||
    'Pengirim: ' || trim(p_sender_name) ||
    case when trim(coalesce(p_notes, '')) <> '' then E'\nCatatan: ' || trim(p_notes) else '' end,
    nullif(trim(coalesce(p_proof_public_url, '')), ''),
    v_markup
  );

  return jsonb_build_object(
    'ok', true,
    'id', v_id,
    'status', 'pending',
    'createdAt', now_utc
  );
end;
$$;

-- One-time token quick review RPC (triggered from Telegram inline button)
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
  now_utc timestamptz := timezone('utc'::text, now());
  v_expires timestamptz;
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
    v_expires := case
      when coalesce(v_sub.duration_days, 0) <= 0 then null
      else now_utc + make_interval(days => v_sub.duration_days)
    end;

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
      starts_at = now_utc,
      expires_at = excluded.expires_at,
      granted_by = 'telegram_quick_approval',
      notes = excluded.notes,
      updated_at = now_utc;

    perform public._dispatch_admin_bot_notification(
      'pro_approved',
      '✅ Pembayaran Disetujui & Pro Aktif!',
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
    'proofStoragePath', v_sub.proof_storage_path
  );
end;
$$;

grant execute on function public.submit_qris_payment_proof(text, text, integer, integer, integer, text, text, text, text, text, text) to authenticated;
grant execute on function public.admin_quick_review_payment_by_key(text, text, text) to anon, authenticated;
notify pgrst, 'reload schema';
