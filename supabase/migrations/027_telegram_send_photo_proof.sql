-- ============================================================================
-- Migration 027: Send QRIS Payment Proof Photo directly in Telegram Bot notif
--   - Creates `payment-proofs` Storage bucket so Telegram servers can fetch
--     the proof photo via HTTPS URL (`sendPhoto`).
--   - Stores `proof_storage_path` on `payment_submissions` so Admin Console
--     auto-deletes the file from Storage right after viewing/reviewing.
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', true)
on conflict (id) do update set public = true;

-- Authenticated users can upload proof images only into their own folder (<uid>/...)
drop policy if exists "payment_proofs_auth_insert" on storage.objects;
create policy "payment_proofs_auth_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Public read so Telegram API servers can download the image for sendPhoto
drop policy if exists "payment_proofs_public_select" on storage.objects;
create policy "payment_proofs_public_select"
  on storage.objects
  for select
  to public
  using (bucket_id = 'payment-proofs');

-- Authenticated users / admin cleanup via Storage API
drop policy if exists "payment_proofs_auth_delete" on storage.objects;
create policy "payment_proofs_auth_delete"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'payment-proofs');

alter table if exists public.payment_submissions
  add column if not exists proof_storage_path text;

-- Update dispatcher to support optional photo URL (uses Telegram sendPhoto when provided)
drop function if exists public._dispatch_admin_bot_notification(text, text, text);
drop function if exists public._dispatch_admin_bot_notification(text, text, text, text);

create or replace function public._dispatch_admin_bot_notification(
  p_event_type text,
  p_title text,
  p_body text,
  p_photo_url text default null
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
      select net.http_post(
        url := v_tg_url,
        headers := '{"Content-Type": "application/json"}'::jsonb,
        body := jsonb_build_object(
          'chat_id', trim(v_cfg.telegram_chat_id),
          'photo', v_clean_photo,
          'caption', left(v_text, 1020)
        )
      ) into v_req_id;
    else
      v_tg_url := 'https://api.telegram.org/bot' || trim(v_cfg.telegram_bot_token) || '/sendMessage';
      select net.http_post(
        url := v_tg_url,
        headers := '{"Content-Type": "application/json"}'::jsonb,
        body := jsonb_build_object(
          'chat_id', trim(v_cfg.telegram_chat_id),
          'text', v_text
        )
      ) into v_req_id;
    end if;
  end if;

  return v_req_id;
exception when others then
  if p_event_type = 'test' then
    raise;
  end if;
  return null;
end;
$$;

revoke all on function public._dispatch_admin_bot_notification(text, text, text, text) from public, anon, authenticated;

-- Update submit_qris_payment_proof to accept optional public photo URL + storage path
drop function if exists public.submit_qris_payment_proof(text, text, integer, integer, integer, text, text, text);
drop function if exists public.submit_qris_payment_proof(text, text, integer, integer, integer, text, text, text, text, text);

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
  p_proof_storage_path text default ''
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
    sender_name, proof_image_data_url, proof_storage_path, notes,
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
    'Pengirim: ' || trim(p_sender_name) ||
    case when trim(coalesce(p_notes, '')) <> '' then E'\nCatatan: ' || trim(p_notes) else '' end || E'\n' ||
    'Segera cek & approve di Admin -> Pro Package.',
    nullif(trim(coalesce(p_proof_public_url, '')), '')
  );

  return jsonb_build_object(
    'ok', true,
    'id', v_id,
    'status', 'pending',
    'createdAt', now_utc
  );
end;
$$;

-- Return proofStoragePath when consuming/reviewing so frontend cleans Storage too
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
  v_storage_path text;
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

  select proof_image_data_url, proof_storage_path into v_img, v_storage_path
  from public.payment_submissions
  where id = trim(coalesce(p_submission_id, ''))
  for update;

  if not found then
    raise exception 'Pengajuan tidak ditemukan.';
  end if;

  update public.payment_submissions
  set proof_image_data_url = null,
      proof_storage_path = null,
      proof_viewed_at = coalesce(proof_viewed_at, now_utc),
      updated_at = now_utc
  where id = trim(coalesce(p_submission_id, ''));

  return jsonb_build_object(
    'ok', true,
    'proofImageDataUrl', v_img,
    'proofStoragePath', v_storage_path,
    'viewedAt', now_utc
  );
end;
$$;

grant execute on function public.submit_qris_payment_proof(text, text, integer, integer, integer, text, text, text, text, text) to authenticated;
grant execute on function public.admin_consume_payment_proof(text, text) to anon, authenticated;
notify pgrst, 'reload schema';
