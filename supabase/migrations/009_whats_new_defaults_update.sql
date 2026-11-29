-- ============================================================================
-- Migration 009: Default Once-Per-Broadcast & Updated What's New Behavior
-- ============================================================================
-- Jalankan di Supabase Dashboard -> SQL Editor -> Run.
-- Idempoten (aman dijalankan berulang kali setelah Migration 008).

-- 1. Ubah default display_mode tabel app_announcements ke 'once_per_broadcast'
alter table public.app_announcements
  alter column display_mode set default 'once_per_broadcast';

-- Opsional: ubah konfigurasi default yang masih 'always_while_active' jika ingin sekali buka saja per versi
update public.app_announcements
set display_mode = 'once_per_broadcast'
where id = 'default'
  and display_mode = 'always_while_active';

-- 2. Perbarui default fallback di admin_get_announcement(p_token)
create or replace function public.admin_get_announcement(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session record;
  row_data record;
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

  select * into row_data
  from public.app_announcements
  where id = 'default'
  limit 1;

  if not found then
    return jsonb_build_object(
      'is_active', false,
      'broadcast_id', '',
      'title', 'What''s New in Cozel',
      'subtitle', 'Pembaruan fitur dan pengumuman resmi untuk semua kreator Cozel.',
      'version_tag', '',
      'display_mode', 'once_per_broadcast',
      'items', '[]'::jsonb,
      'updated_at', now_utc
    );
  end if;

  return jsonb_build_object(
    'is_active', row_data.is_active,
    'broadcast_id', row_data.broadcast_id,
    'title', row_data.title,
    'subtitle', row_data.subtitle,
    'version_tag', row_data.version_tag,
    'display_mode', row_data.display_mode,
    'items', coalesce(row_data.items, '[]'::jsonb),
    'updated_at', row_data.updated_at
  );
end;
$$;

-- 3. Perbarui fallback clean_mode di admin_save_announcement agar default 'once_per_broadcast'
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
set search_path = public, storage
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

  -- Hapus otomatis gambar lama di Storage DB yang sudah tidak dipakai di daftar item baru
  select array_agg(old_elem->>'imageStoragePath')
  into v_orphan_paths
  from jsonb_array_elements(coalesce(v_old_items, '[]'::jsonb)) as old_elem
  where nullif(trim(coalesce(old_elem->>'imageStoragePath', '')), '') is not null
    and not exists (
      select 1
      from jsonb_array_elements(v_new_items) as new_elem
      where (new_elem->>'imageStoragePath') = (old_elem->>'imageStoragePath')
    );

  if v_orphan_paths is not null and array_length(v_orphan_paths, 1) > 0 then
    delete from storage.objects
    where bucket_id = 'announcement-assets'
      and name = any(v_orphan_paths);
  end if;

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
    'purged_images', coalesce(array_length(v_orphan_paths, 1), 0)
  );
end;
$$;
