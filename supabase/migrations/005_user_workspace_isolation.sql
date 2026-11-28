-- ============================================================================
-- Migration 005: Strict Per-User Workspace Isolation (Profiles, Projects, Chat)
-- ============================================================================
-- Jalankan di Supabase Dashboard -> SQL Editor -> Run.
-- Idempoten (aman dijalankan berulang kali).

-- 1. Tambah kolom workspace_key (ID berbasis nama user) pada profiles, projects, & chat_sessions
alter table public.profiles
  add column if not exists workspace_key text;

alter table public.projects
  add column if not exists workspace_key text;

alter table public.chat_sessions
  add column if not exists workspace_key text;

create unique index if not exists idx_profiles_workspace_key
  on public.profiles(workspace_key)
  where workspace_key is not null;

create index if not exists idx_projects_owner_workspace
  on public.projects(owner_id, workspace_key);

create index if not exists idx_chat_sessions_owner_workspace
  on public.chat_sessions(owner_id, workspace_key);

-- 2. Default owner_id = auth.uid() pada semua tabel milik user
alter table public.brands alter column owner_id set default auth.uid();
alter table public.projects alter column owner_id set default auth.uid();
alter table public.project_versions alter column owner_id set default auth.uid();
alter table public.content_library alter column owner_id set default auth.uid();
alter table public.user_assets alter column owner_id set default auth.uid();
alter table public.user_fonts alter column owner_id set default auth.uid();
alter table public.sync_metadata alter column owner_id set default auth.uid();
alter table public.chat_sessions alter column owner_id set default auth.uid();

-- 3. Cabut seluruh akses role anon yang tidak terautentikasi dari tabel data user
revoke all on public.profiles from anon;
revoke all on public.brands from anon;
revoke all on public.projects from anon;
revoke all on public.project_versions from anon;
revoke all on public.content_library from anon;
revoke all on public.user_assets from anon;
revoke all on public.user_fonts from anon;
revoke all on public.sync_metadata from anon;
revoke all on public.chat_sessions from anon;

grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.brands to authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, update, delete on public.project_versions to authenticated;
grant select, insert, update, delete on public.content_library to authenticated;
grant select, insert, update, delete on public.user_assets to authenticated;
grant select, insert, update, delete on public.user_fonts to authenticated;
grant select, insert, update, delete on public.sync_metadata to authenticated;
grant select, insert, update, delete on public.chat_sessions to authenticated;

-- 4. Perketat RLS policy khusus authenticated (pemilik sendiri saja)
drop policy if exists "profiles_owner_all" on public.profiles;
create policy "profiles_owner_all" on public.profiles
  for all to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "brands_owner_all" on public.brands;
create policy "brands_owner_all" on public.brands
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "projects_owner_all" on public.projects;
create policy "projects_owner_all" on public.projects
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "project_versions_owner_all" on public.project_versions;
create policy "project_versions_owner_all" on public.project_versions
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "content_library_owner_all" on public.content_library;
create policy "content_library_owner_all" on public.content_library
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "user_assets_owner_all" on public.user_assets;
create policy "user_assets_owner_all" on public.user_assets
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "user_fonts_owner_all" on public.user_fonts;
create policy "user_fonts_owner_all" on public.user_fonts
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "sync_metadata_owner_all" on public.sync_metadata;
create policy "sync_metadata_owner_all" on public.sync_metadata
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "chat_sessions_owner_all" on public.chat_sessions;
create policy "chat_sessions_owner_all" on public.chat_sessions
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 5. Trigger pencegah pemalsuan owner_id / penimpaan data lintas user
create or replace function public.enforce_owner_id_integrity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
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

drop trigger if exists trg_brands_owner_lock on public.brands;
create trigger trg_brands_owner_lock
  before insert or update on public.brands
  for each row execute function public.enforce_owner_id_integrity();

drop trigger if exists trg_projects_owner_lock on public.projects;
create trigger trg_projects_owner_lock
  before insert or update on public.projects
  for each row execute function public.enforce_owner_id_integrity();

drop trigger if exists trg_project_versions_owner_lock on public.project_versions;
create trigger trg_project_versions_owner_lock
  before insert or update on public.project_versions
  for each row execute function public.enforce_owner_id_integrity();

drop trigger if exists trg_content_library_owner_lock on public.content_library;
create trigger trg_content_library_owner_lock
  before insert or update on public.content_library
  for each row execute function public.enforce_owner_id_integrity();

drop trigger if exists trg_user_assets_owner_lock on public.user_assets;
create trigger trg_user_assets_owner_lock
  before insert or update on public.user_assets
  for each row execute function public.enforce_owner_id_integrity();

drop trigger if exists trg_user_fonts_owner_lock on public.user_fonts;
create trigger trg_user_fonts_owner_lock
  before insert or update on public.user_fonts
  for each row execute function public.enforce_owner_id_integrity();

drop trigger if exists trg_sync_metadata_owner_lock on public.sync_metadata;
create trigger trg_sync_metadata_owner_lock
  before insert or update on public.sync_metadata
  for each row execute function public.enforce_owner_id_integrity();

drop trigger if exists trg_chat_sessions_owner_lock on public.chat_sessions;
create trigger trg_chat_sessions_owner_lock
  before insert or update on public.chat_sessions
  for each row execute function public.enforce_owner_id_integrity();
