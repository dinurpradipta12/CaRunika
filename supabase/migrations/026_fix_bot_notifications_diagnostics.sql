-- ============================================================================
-- Migration 026: Fix pg_net search_path & return real diagnostics on Test Bot
-- ============================================================================

create extension if not exists pg_net;

drop function if exists public._dispatch_admin_bot_notification(text, text, text);

create or replace function public._dispatch_admin_bot_notification(
  p_event_type text,
  p_title text,
  p_body text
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

  if trim(coalesce(v_cfg.webhook_url, '')) <> '' then
    select net.http_post(
      url := trim(v_cfg.webhook_url),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := jsonb_build_object(
        'content', v_text,
        'event', p_event_type,
        'title', p_title,
        'body', p_body,
        'timestamp', timezone('utc'::text, now())
      )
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

revoke all on function public._dispatch_admin_bot_notification(text, text, text) from public, anon, authenticated;

create or replace function public.admin_send_test_bot_notification(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, net, extensions
as $$
declare
  v_session record;
  v_cfg record;
  v_req_id bigint;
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

  if not found then
    raise exception 'Konfigurasi bot belum disimpan.';
  end if;

  if (trim(coalesce(v_cfg.telegram_bot_token, '')) = '' or trim(coalesce(v_cfg.telegram_chat_id, '')) = '')
     and trim(coalesce(v_cfg.webhook_url, '')) = '' then
    raise exception 'Isi Telegram Bot Token & Chat ID (atau Webhook URL) terlebih dahulu.';
  end if;

  v_req_id := public._dispatch_admin_bot_notification(
    'test',
    'Test Notifikasi Bot Cozel Berhasil!',
    'Bot notifikasi Admin sudah terhubung dan siap mengirim laporan member baru & pembayaran Pro QRIS secara real-time.'
  );

  return jsonb_build_object(
    'ok', true,
    'requestId', v_req_id,
    'sentAt', now_utc
  );
end;
$$;

grant execute on function public.admin_send_test_bot_notification(text) to anon, authenticated;
notify pgrst, 'reload schema';
