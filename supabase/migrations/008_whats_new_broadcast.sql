-- ============================================================================
-- Migration 008: What's New in Cozel Broadcast Modal & Auto-Purge Image Storage
-- ============================================================================
-- Jalankan di Supabase Dashboard -> SQL Editor -> Run.
-- Idempoten (aman dijalankan berulang kali).

-- 1. Tabel public.app_announcements (satu konfigurasi global 'default' yang dikelola Admin)
create table if not exists public.app_announcements (
  id text primary key default 'default',
  is_active boolean not null default false,
  broadcast_id text not null default '',
  title text not null default 'What''s New in Cozel',
  subtitle text not null default '',
  version_tag text not null default '',
  display_mode text not null default 'always_while_active'
    check (display_mode in ('always_while_active', 'once_per_broadcast')),
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default timezone('utc'::text, now())
);

-- Trigger updated_at otomatis
drop trigger if exists trg_app_announcements_updated on public.app_announcements;
create trigger trg_app_announcements_updated
  before update on public.app_announcements
  for each row execute function public.set_updated_at();

-- Strict RLS: tidak bisa diakses langsung dari REST (hanya via RPC resmi)
alter table public.app_announcements enable row level security;
alter table public.app_announcements force row level security;
revoke all on public.app_announcements from anon, authenticated;

-- 2. Storage Bucket khusus gambar What's New ('announcement-assets')
insert into storage.buckets (id, name, public)
values ('announcement-assets', 'announcement-assets', true)
on conflict (id) do update set public = true;

drop policy if exists "announcement_assets_public_read" on storage.objects;
create policy "announcement_assets_public_read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'announcement-assets');

drop policy if exists "announcement_assets_auth_insert" on storage.objects;
create policy "announcement_assets_auth_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'announcement-assets');

drop policy if exists "announcement_assets_auth_update" on storage.objects;
create policy "announcement_assets_auth_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'announcement-assets')
  with check (bucket_id = 'announcement-assets');

drop policy if exists "announcement_assets_auth_delete" on storage.objects;
create policy "announcement_assets_auth_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'announcement-assets');

-- 3. RPC Publik: hanya membaca pengumuman yang sedang berstatus is_active = true
create or replace function public.get_active_announcement()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  row_data record;
begin
  select * into row_data
  from public.app_announcements
  where id = 'default'
    and is_active = true
  limit 1;

  if not found then
    return jsonb_build_object(
      'is_active', false,
      'items', '[]'::jsonb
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

-- 4. RPC Admin: mengambil konfigurasi lengkap (baik draft maupun aktif)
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
      'display_mode', 'always_while_active',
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

-- 5. RPC Admin: hapus 1 file gambar lama secara langsung saat diganti/dihapus di Admin UI
create or replace function public.admin_delete_announcement_image(
  p_token text,
  p_storage_path text
)
returns jsonb
language plpgsql
security definer
set search_path = public, storage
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

  if clean_path <> '' then
    delete from storage.objects
    where bucket_id = 'announcement-assets'
      and name = clean_path;
  end if;

  return jsonb_build_object('ok', true, 'deleted_path', clean_path);
end;
$$;

-- 6. RPC Admin: simpan/broadcast/hentikan What's New + bersihkan otomatis gambar lama yg tidak dipakai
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
    when p_display_mode = 'once_per_broadcast' then 'once_per_broadcast'
    else 'always_while_active'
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

  -- Cari semua imageStoragePath lama yang sudah tidak ada di daftar item baru, lalu hapus dari Storage DB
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

grant execute on function public.get_active_announcement() to anon, authenticated;
grant execute on function public.admin_get_announcement(text) to anon, authenticated;
grant execute on function public.admin_delete_announcement_image(text, text) to anon, authenticated;
grant execute on function public.admin_save_announcement(text, boolean, text, text, text, text, text, jsonb) to anon, authenticated;
