-- ============================================================================
-- Migration 021: Fix 403 Forbidden on admin_save_announcement & storage purge
-- Root cause:
--   1. Supabase blocks direct `DELETE FROM storage.objects` inside SQL RPCs
--      with SQLSTATE 42501 (`insufficient_privilege`), surfaced as HTTP 403
--      whenever old announcement items had an uploaded `imageStoragePath` that
--      was replaced/removed (e.g. via "Generate Update Terbaru").
--   2. `FORCE ROW LEVEL SECURITY` on `public.app_announcements` without table
--      policies could also block SECURITY DEFINER writes depending on role.
-- Fix:
--   - Keep strict table-level RLS (`revoke all from public, anon, authenticated`)
--     without `FORCE ROW LEVEL SECURITY` so SECURITY DEFINER RPCs write cleanly.
--   - Return `orphan_paths` to the client so the frontend deletes unused files
--     via the official Supabase Storage API (`storage.from(...).remove(...)`).
--   - Ensure `execute` grants exist for `anon, authenticated` + reload PostgREST.
-- ============================================================================

alter table if exists public.app_announcements enable row level security;
alter table if exists public.app_announcements no force row level security;
revoke all on public.app_announcements from public, anon, authenticated;

create or replace function public.admin_delete_announcement_image(
  p_token text,
  p_storage_path text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session record;
  clean_path text := trim(coalesce(p_storage_path, ''));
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

  return jsonb_build_object(
    'ok', true,
    'use_storage_api', true,
    'deleted_path', clean_path
  );
end;
$$;

create or replace function public.admin_save_announcement(
  p_token text,
  p_is_active boolean,
  p_broadcast_id text,
  p_title text,
  p_subtitle text,
  p_version_tag text,
  p_display_mode text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session record;
  v_old_items jsonb := '[]'::jsonb;
  v_new_items jsonb := coalesce(p_items, '[]'::jsonb);
  v_orphan_paths text[];
  now_utc timestamptz := timezone('utc'::text, now());
  clean_mode text := case
    when p_display_mode = 'always_while_active' then 'always_while_active'
    else 'once_per_broadcast'
  end;
begin
  select token into v_session
  from public.admin_sessions
  where token = trim(coalesce(p_token, ''))
    and expires_at > now_utc
  limit 1;

  if not found then
    raise exception 'Unauthorized admin session';
  end if;

  select coalesce(items, '[]'::jsonb) into v_old_items
  from public.app_announcements
  where id = 'default';

  -- Collect orphaned Storage paths to be removed cleanly via Supabase Storage API
  select array_agg(old_elem->>'imageStoragePath')
  into v_orphan_paths
  from jsonb_array_elements(coalesce(v_old_items, '[]'::jsonb)) as old_elem
  where nullif(trim(coalesce(old_elem->>'imageStoragePath', '')), '') is not null
    and not exists (
      select 1
      from jsonb_array_elements(v_new_items) as new_elem
      where (new_elem->>'imageStoragePath') = (old_elem->>'imageStoragePath')
    );

  insert into public.app_announcements (
    id, is_active, broadcast_id, title, subtitle, version_tag, display_mode, items, updated_at
  )
  values (
    'default',
    coalesce(p_is_active, false),
    coalesce(nullif(trim(p_broadcast_id), ''), to_char(now_utc, 'YYYYMMDDHH24MISS')),
    coalesce(nullif(trim(p_title), ''), 'What''s New in Cozel'),
    coalesce(trim(p_subtitle), ''),
    coalesce(trim(p_version_tag), ''),
    clean_mode,
    v_new_items,
    now_utc
  )
  on conflict (id) do update set
    is_active = excluded.is_active,
    broadcast_id = excluded.broadcast_id,
    title = excluded.title,
    subtitle = excluded.subtitle,
    version_tag = excluded.version_tag,
    display_mode = excluded.display_mode,
    items = excluded.items,
    updated_at = excluded.updated_at;

  return jsonb_build_object(
    'ok', true,
    'updated_at', now_utc,
    'orphan_paths', coalesce(to_jsonb(v_orphan_paths), '[]'::jsonb)
  );
end;
$$;

grant execute on function public.get_active_announcement() to anon, authenticated;
grant execute on function public.admin_get_announcement(text) to anon, authenticated;
grant execute on function public.admin_delete_announcement_image(text, text) to anon, authenticated;
grant execute on function public.admin_save_announcement(text, boolean, text, text, text, text, text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
