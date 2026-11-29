-- ============================================================================
-- Migration 013: Fix Client Review RPC Owner Lock + PostgREST Schema Reload
-- ============================================================================
-- Jalankan di Supabase Dashboard -> SQL Editor -> Run.
-- Idempoten (aman dijalankan berulang kali).

-- 1. Trigger khusus client_review_links agar update status review dari RPC public
--    tidak terblokir oleh cross-user lock, sementara update langsung tetap terkunci ke owner_id.
create or replace function public.enforce_client_review_link_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('cozel.review_rpc', true) = '1' then
    return new;
  end if;

  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.owner_id := auth.uid();
    elsif tg_op = 'UPDATE' then
      if old.owner_id <> auth.uid() or new.owner_id <> old.owner_id then
        raise exception 'Cross-user modification denied';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_client_review_links_owner_lock on public.client_review_links;
create trigger trg_client_review_links_owner_lock
  before insert or update on public.client_review_links
  for each row execute function public.enforce_client_review_link_owner();

-- 2. Perbarui submit_client_review_feedback agar menyetel cozel.review_rpc = '1'
--    sebelum mengupdate review_status di client_review_links.
create or replace function public.submit_client_review_feedback(
  p_token text,
  p_reviewer_name text,
  p_decision text,
  p_slide_index integer default null,
  p_comment text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.client_review_links%rowtype;
  v_clean_decision text;
  v_clean_name text;
  v_clean_comment text;
  v_comment_id text;
  v_now timestamptz := timezone('utc'::text, now());
  v_next_status text;
begin
  select * into v_link
  from public.client_review_links
  where share_token = trim(coalesce(p_token, ''))
    and is_active = true
    and (expires_at is null or expires_at > v_now)
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Link review tidak ditemukan atau sudah tidak aktif.');
  end if;

  v_clean_decision := case
    when p_decision in ('comment', 'changes_requested', 'approved') then p_decision
    else 'comment'
  end;

  if v_clean_decision = 'comment' and not v_link.allow_comments then
    return jsonb_build_object('ok', false, 'error', 'Komentar pada link review ini sedang dinonaktifkan.');
  end if;

  v_clean_name := coalesce(nullif(left(trim(coalesce(p_reviewer_name, '')), 80), ''), 'Klien');
  v_clean_comment := left(trim(coalesce(p_comment, '')), 2000);
  if v_clean_comment = '' and v_clean_decision = 'approved' then
    v_clean_comment := 'Konten disetujui untuk tayang.';
  elsif v_clean_comment = '' and v_clean_decision = 'changes_requested' then
    v_clean_comment := 'Mohon dilakukan revisi pada catatan berikut.';
  end if;

  if v_clean_comment = '' then
    return jsonb_build_object('ok', false, 'error', 'Tulis komentar terlebih dahulu.');
  end if;

  v_comment_id := 'crc_' || replace(gen_random_uuid()::text, '-', '');

  insert into public.client_review_comments (
    id, review_link_id, owner_id, slide_index, reviewer_name, decision, comment, is_resolved, created_at
  ) values (
    v_comment_id, v_link.id, v_link.owner_id, p_slide_index, v_clean_name, v_clean_decision, v_clean_comment, false, v_now
  );

  v_next_status := case
    when v_clean_decision = 'approved' then 'approved'
    when v_clean_decision = 'changes_requested' then 'changes_requested'
    else v_link.review_status
  end;

  perform set_config('cozel.review_rpc', '1', true);

  update public.client_review_links
  set review_status = v_next_status,
      last_reviewed_at = v_now,
      updated_at = v_now
  where id = v_link.id;

  return jsonb_build_object(
    'ok', true,
    'reviewStatus', v_next_status,
    'comment', jsonb_build_object(
      'id', v_comment_id,
      'reviewLinkId', v_link.id,
      'slideIndex', p_slide_index,
      'reviewerName', v_clean_name,
      'decision', v_clean_decision,
      'comment', v_clean_comment,
      'isResolved', false,
      'createdAt', v_now
    )
  );
end;
$$;

revoke all on function public.get_client_review_by_token(text) from public;
grant execute on function public.get_client_review_by_token(text) to anon, authenticated;

revoke all on function public.submit_client_review_feedback(text, text, text, integer, text) from public;
grant execute on function public.submit_client_review_feedback(text, text, text, integer, text) to anon, authenticated;

-- Reload schema cache PostgREST supaya RPC langsung dikenali tanpa jeda
notify pgrst, 'reload schema';
