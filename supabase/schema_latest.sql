-- ============================================================================
-- Cozel - AI Carousel Development — Complete Idempotent Supabase SQL Schema
-- Jalankan seluruh script ini di Supabase Dashboard -> SQL Editor -> Run.
-- Aman dijalankan ulang berkali-kali (menggunakan IF NOT EXISTS & DROP IF EXISTS).
-- Mencakup: Profiles, Brands, Projects, Versions, Templates, Content Library,
-- Assets, Fonts, Sync Metadata, Private Storage Buckets, dan Chat Sessions (24h TTL).
-- ============================================================================

create extension if not exists "pgcrypto";

-- Helper trigger function to maintain updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc'::text, now());
  return new;
end;
$$;

-- 1. profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Creator',
  workspace_key text,
  preferences jsonb not null default '{}'::jsonb,
  writing_rules text not null default '',
  ai_skills_config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);
alter table public.profiles add column if not exists workspace_key text;
alter table public.profiles add column if not exists writing_rules text not null default '';
alter table public.profiles add column if not exists ai_skills_config jsonb not null default '{}'::jsonb;
create unique index if not exists idx_profiles_workspace_key on public.profiles(workspace_key) where workspace_key is not null;

-- 2. brands
create table if not exists public.brands (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  logo_path text,
  colors jsonb not null default '{}'::jsonb,
  typography jsonb not null default '{}'::jsonb,
  brand_voice jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);
create index if not exists idx_brands_owner on public.brands(owner_id);
create index if not exists idx_brands_name on public.brands(owner_id, lower(name));

-- 3. projects
create table if not exists public.projects (
  id text primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  workspace_key text,
  brand_id text references public.brands(id) on delete set null,
  title text not null,
  platform text not null default 'Instagram',
  width integer not null default 1080,
  height integer not null default 1350,
  thumbnail_path text,
  project_data jsonb not null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);
alter table public.projects add column if not exists workspace_key text;
alter table public.projects alter column owner_id set default auth.uid();
create index if not exists idx_projects_owner_updated on public.projects(owner_id, updated_at desc);
create index if not exists idx_projects_owner_workspace on public.projects(owner_id, workspace_key);
create index if not exists idx_projects_brand on public.projects(brand_id);
create index if not exists idx_projects_title on public.projects(owner_id, lower(title));

-- 4. project_versions
create table if not exists public.project_versions (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  version_number integer not null,
  project_data jsonb not null,
  created_at timestamptz not null default timezone('utc'::text, now())
);
create index if not exists idx_project_versions_project on public.project_versions(project_id, version_number desc);

-- 5. templates
create table if not exists public.templates (
  id text primary key,
  owner_id uuid references auth.users(id) on delete cascade,
  name text not null,
  category text not null,
  template_data jsonb not null,
  is_public boolean not null default false,
  created_at timestamptz not null default timezone('utc'::text, now())
);
create index if not exists idx_templates_category on public.templates(category);
create index if not exists idx_templates_owner on public.templates(owner_id);

-- 6. content_library
create table if not exists public.content_library (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  title text not null,
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);
create index if not exists idx_content_library_owner_cat on public.content_library(owner_id, category);

-- 7. user_assets
create table if not exists public.user_assets (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id text references public.projects(id) on delete set null,
  asset_type text not null,
  file_path text not null,
  file_name text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now())
);
create index if not exists idx_user_assets_owner_project on public.user_assets(owner_id, project_id);

-- 8. user_fonts
create table if not exists public.user_fonts (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  font_name text not null,
  font_family text not null,
  storage_path text not null,
  format text not null,
  created_at timestamptz not null default timezone('utc'::text, now())
);
create index if not exists idx_user_fonts_owner on public.user_fonts(owner_id);

-- 9. sync_metadata
create table if not exists public.sync_metadata (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null,
  entity_id text not null,
  local_updated_at timestamptz,
  cloud_updated_at timestamptz,
  sync_status text not null default 'synced'
);
create index if not exists idx_sync_metadata_owner_entity on public.sync_metadata(owner_id, entity_type, entity_id);

-- 10. chat_sessions (24-Hour Assistant Memory & History)
create table if not exists public.chat_sessions (
  id text primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  workspace_key text,
  title text not null default 'Sesi Cozel Baru',
  messages jsonb not null default '[]'::jsonb,
  local_draft jsonb not null default '{}'::jsonb,
  preview_data jsonb,
  selected_template_id text not null default 'tpl-monochrome-ink',
  aspect_ratio text not null default '4:5',
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  expires_at timestamptz not null default (timezone('utc'::text, now()) + interval '24 hours')
);
alter table public.chat_sessions add column if not exists workspace_key text;
alter table public.chat_sessions alter column owner_id set default auth.uid();
create index if not exists idx_chat_sessions_owner_updated on public.chat_sessions(owner_id, updated_at desc);
create index if not exists idx_chat_sessions_owner_workspace on public.chat_sessions(owner_id, workspace_key);
create index if not exists idx_chat_sessions_expires_at on public.chat_sessions(expires_at);

-- Triggers for updated_at
drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_brands_updated on public.brands;
create trigger trg_brands_updated before update on public.brands
  for each row execute function public.set_updated_at();

drop trigger if exists trg_projects_updated on public.projects;
create trigger trg_projects_updated before update on public.projects
  for each row execute function public.set_updated_at();

drop trigger if exists trg_content_library_updated on public.content_library;
create trigger trg_content_library_updated before update on public.content_library
  for each row execute function public.set_updated_at();

drop trigger if exists trg_chat_sessions_updated on public.chat_sessions;
create trigger trg_chat_sessions_updated before update on public.chat_sessions
  for each row execute function public.set_updated_at();

-- Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.brands enable row level security;
alter table public.projects enable row level security;
alter table public.project_versions enable row level security;
alter table public.templates enable row level security;
alter table public.content_library enable row level security;
alter table public.user_assets enable row level security;
alter table public.user_fonts enable row level security;
alter table public.sync_metadata enable row level security;
alter table public.chat_sessions enable row level security;

-- Revoke anon access from all user-owned tables
revoke all on public.profiles from anon;
revoke all on public.brands from anon;
revoke all on public.projects from anon;
revoke all on public.project_versions from anon;
revoke all on public.content_library from anon;
revoke all on public.user_assets from anon;
revoke all on public.user_fonts from anon;
revoke all on public.sync_metadata from anon;
revoke all on public.chat_sessions from anon;

-- Owner-only RLS policies (idempotent, authenticated only)
drop policy if exists "profiles_owner_all" on public.profiles;
create policy "profiles_owner_all" on public.profiles
  for all to authenticated using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "brands_owner_all" on public.brands;
create policy "brands_owner_all" on public.brands
  for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "projects_owner_all" on public.projects;
create policy "projects_owner_all" on public.projects
  for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "project_versions_owner_all" on public.project_versions;
create policy "project_versions_owner_all" on public.project_versions
  for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "templates_select_public_or_owner" on public.templates;
create policy "templates_select_public_or_owner" on public.templates
  for select using (is_public = true or auth.uid() = owner_id);

drop policy if exists "templates_write_owner" on public.templates;
create policy "templates_write_owner" on public.templates
  for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "content_library_owner_all" on public.content_library;
create policy "content_library_owner_all" on public.content_library
  for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "user_assets_owner_all" on public.user_assets;
create policy "user_assets_owner_all" on public.user_assets
  for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "user_fonts_owner_all" on public.user_fonts;
create policy "user_fonts_owner_all" on public.user_fonts
  for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "sync_metadata_owner_all" on public.sync_metadata;
create policy "sync_metadata_owner_all" on public.sync_metadata
  for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "chat_sessions_owner_all" on public.chat_sessions;
create policy "chat_sessions_owner_all" on public.chat_sessions
  for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- Enforce owner_id integrity via BEFORE INSERT/UPDATE triggers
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

drop trigger if exists trg_projects_owner_lock on public.projects;
create trigger trg_projects_owner_lock before insert or update on public.projects
  for each row execute function public.enforce_owner_id_integrity();

drop trigger if exists trg_chat_sessions_owner_lock on public.chat_sessions;
create trigger trg_chat_sessions_owner_lock before insert or update on public.chat_sessions
  for each row execute function public.enforce_owner_id_integrity();

-- Helper RPC / Cron cleanup for expired (>24h) chat sessions
create or replace function public.cleanup_expired_chat_sessions()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  delete from public.chat_sessions
  where expires_at <= timezone('utc'::text, now());
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;
revoke all on function public.cleanup_expired_chat_sessions() from public, anon, authenticated;

-- Private Storage Buckets
insert into storage.buckets (id, name, public)
values
  ('carousel-assets', 'carousel-assets', false),
  ('carousel-fonts', 'carousel-fonts', false),
  ('carousel-references', 'carousel-references', false),
  ('carousel-thumbnails', 'carousel-thumbnails', false)
on conflict (id) do nothing;

-- Owner-scoped storage folder RLS: path must start with <auth.uid()>/
drop policy if exists "storage_owner_read" on storage.objects;
create policy "storage_owner_read" on storage.objects
  for select to authenticated
  using (
    bucket_id in ('carousel-assets', 'carousel-fonts', 'carousel-references', 'carousel-thumbnails')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "storage_owner_insert" on storage.objects;
create policy "storage_owner_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('carousel-assets', 'carousel-fonts', 'carousel-references', 'carousel-thumbnails')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "storage_owner_update" on storage.objects;
create policy "storage_owner_update" on storage.objects
  for update to authenticated
  using (
    bucket_id in ('carousel-assets', 'carousel-fonts', 'carousel-references', 'carousel-thumbnails')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "storage_owner_delete" on storage.objects;
create policy "storage_owner_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('carousel-assets', 'carousel-fonts', 'carousel-references', 'carousel-thumbnails')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 11. early_access_config (Hardened: zero direct REST access; accessed only via SECURITY DEFINER RPCs)
create table if not exists public.early_access_config (
  id text primary key,
  gate_enabled boolean not null default false,
  headline text not null default 'Akses Privat Cozel — Early Access',
  message text not null default 'Aplikasi ini sedang dalam tahap uji coba terbatas sebelum rilis publik.',
  links jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.early_access_config enable row level security;

drop policy if exists "early_access_config_read_all" on public.early_access_config;
drop policy if exists "early_access_config_write_authenticated" on public.early_access_config;
revoke all on public.early_access_config from public, anon, authenticated;

-- 12. Private server-side admin credentials & sessions
create table if not exists public.admin_credentials (
  username text primary key,
  pass_hash text not null,
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.admin_credentials enable row level security;
revoke all on public.admin_credentials from public, anon, authenticated;

insert into public.admin_credentials (username, pass_hash)
values ('arunika', crypt('Ar4925', gen_salt('bf')))
on conflict (username) do nothing;

create table if not exists public.admin_sessions (
  token text primary key,
  username text not null references public.admin_credentials(username) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_admin_sessions_expires on public.admin_sessions(expires_at);
alter table public.admin_sessions enable row level security;
revoke all on public.admin_sessions from public, anon, authenticated;

create or replace function public.get_early_access_public_status()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cfg record;
begin
  select gate_enabled, headline, message, updated_at
  into cfg
  from public.early_access_config
  where id = 'default'
  limit 1;

  if not found then
    return jsonb_build_object(
      'gate_enabled', false,
      'headline', 'Akses Privat Cozel — Early Access',
      'message', 'Aplikasi ini sedang dalam tahap uji coba terbatas sebelum rilis publik. Buka melalui link undangan Early Access atau masukkan kode akses Anda.',
      'updated_at', timezone('utc'::text, now())
    );
  end if;

  return jsonb_build_object(
    'gate_enabled', cfg.gate_enabled,
    'headline', cfg.headline,
    'message', cfg.message,
    'updated_at', cfg.updated_at
  );
end;
$$;

create or replace function public.verify_early_access_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_code text := upper(trim(coalesce(p_code, '')));
  cfg record;
  elem jsonb;
  idx integer := 0;
  found_idx integer := -1;
  found_link jsonb := null;
  v_active boolean;
  v_exp text;
  v_max integer;
  v_uses integer;
  now_utc timestamptz := timezone('utc'::text, now());
  updated_links jsonb;
begin
  if clean_code = '' then
    return jsonb_build_object('ok', false, 'reason', 'Masukkan kode Early Access terlebih dahulu.');
  end if;

  select * into cfg
  from public.early_access_config
  where id = 'default'
  for update;

  if not found or jsonb_typeof(cfg.links) <> 'array' then
    return jsonb_build_object('ok', false, 'reason', 'Kode Early Access tidak ditemukan.');
  end if;

  for elem in select value from jsonb_array_elements(cfg.links) loop
    if upper(coalesce(elem->>'code', '')) = clean_code then
      found_idx := idx;
      found_link := elem;
      exit;
    end if;
    idx := idx + 1;
  end loop;

  if found_idx < 0 or found_link is null then
    return jsonb_build_object('ok', false, 'reason', 'Kode Early Access tidak ditemukan.');
  end if;

  v_active := coalesce((found_link->>'active')::boolean, false);
  if not v_active then
    return jsonb_build_object('ok', false, 'reason', 'Link Early Access ini telah dinonaktifkan oleh Admin.');
  end if;

  v_exp := nullif(trim(coalesce(found_link->>'expiresAt', '')), '');
  if v_exp is not null and (v_exp::timestamptz) <= now_utc then
    return jsonb_build_object('ok', false, 'reason', 'Masa aktif link Early Access ini sudah habis.');
  end if;

  v_uses := coalesce((found_link->>'uses')::integer, 0);
  v_max := nullif(trim(coalesce(found_link->>'maxUses', '')), '')::integer;
  if v_max is not null and v_max > 0 and v_uses >= v_max then
    return jsonb_build_object('ok', false, 'reason', 'Batas pemakaian link Early Access ini sudah tercapai.');
  end if;

  found_link := jsonb_set(found_link, '{uses}', to_jsonb(v_uses + 1), true);
  found_link := jsonb_set(found_link, '{lastUsedAt}', to_jsonb(now_utc), true);
  updated_links := jsonb_set(cfg.links, array[found_idx::text], found_link, false);

  update public.early_access_config
  set links = updated_links, updated_at = now_utc
  where id = 'default';

  return jsonb_build_object(
    'ok', true,
    'code', coalesce(found_link->>'code', clean_code),
    'label', coalesce(found_link->>'label', clean_code),
    'granted_at', now_utc
  );
end;
$$;

create or replace function public.check_early_access_grant(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_code text := upper(trim(coalesce(p_code, '')));
  cfg record;
  elem jsonb;
  v_active boolean;
  v_exp text;
  now_utc timestamptz := timezone('utc'::text, now());
begin
  select gate_enabled, links into cfg
  from public.early_access_config
  where id = 'default'
  limit 1;

  if not found or not cfg.gate_enabled then
    return jsonb_build_object('allowed', true);
  end if;

  if clean_code = '' or jsonb_typeof(cfg.links) <> 'array' then
    return jsonb_build_object('allowed', false);
  end if;

  for elem in select value from jsonb_array_elements(cfg.links) loop
    if upper(coalesce(elem->>'code', '')) = clean_code then
      v_active := coalesce((elem->>'active')::boolean, false);
      v_exp := nullif(trim(coalesce(elem->>'expiresAt', '')), '');
      if v_active and (v_exp is null or (v_exp::timestamptz) > now_utc) then
        return jsonb_build_object('allowed', true);
      end if;
      return jsonb_build_object('allowed', false);
    end if;
  end loop;

  return jsonb_build_object('allowed', false);
end;
$$;

create or replace function public.admin_login(p_username text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_user text := lower(trim(coalesce(p_username, '')));
  clean_pass text := trim(coalesce(p_password, ''));
  cred record;
  v_token text;
  v_expires timestamptz := timezone('utc'::text, now()) + interval '4 hours';
begin
  if clean_user = '' or clean_pass = '' then
    return jsonb_build_object('ok', false, 'error', 'Username atau password administrator salah.');
  end if;

  delete from public.admin_sessions where expires_at <= timezone('utc'::text, now());

  select username, pass_hash into cred
  from public.admin_credentials
  where username = clean_user
  limit 1;

  if not found or crypt(clean_pass, cred.pass_hash) <> cred.pass_hash then
    return jsonb_build_object('ok', false, 'error', 'Username atau password administrator salah.');
  end if;

  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.admin_sessions (token, username, expires_at)
  values (v_token, cred.username, v_expires);

  return jsonb_build_object(
    'ok', true,
    'token', v_token,
    'expires_at', v_expires
  );
end;
$$;

create or replace function public.admin_logout(p_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(trim(p_token), '') <> '' then
    delete from public.admin_sessions where token = trim(p_token);
  end if;
end;
$$;

create or replace function public.admin_get_early_access_config(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session record;
  cfg record;
begin
  select token into v_session
  from public.admin_sessions
  where token = trim(coalesce(p_token, ''))
    and expires_at > timezone('utc'::text, now())
  limit 1;

  if not found then
    raise exception 'Unauthorized admin session';
  end if;

  select gate_enabled, headline, message, links, updated_at
  into cfg
  from public.early_access_config
  where id = 'default'
  limit 1;

  if not found then
    return jsonb_build_object(
      'gate_enabled', false,
      'headline', 'Akses Privat Cozel — Early Access',
      'message', 'Aplikasi ini sedang dalam tahap uji coba terbatas sebelum rilis publik. Buka melalui link undangan Early Access atau masukkan kode akses Anda.',
      'links', '[]'::jsonb,
      'updated_at', timezone('utc'::text, now())
    );
  end if;

  return jsonb_build_object(
    'gate_enabled', cfg.gate_enabled,
    'headline', cfg.headline,
    'message', cfg.message,
    'links', cfg.links,
    'updated_at', cfg.updated_at
  );
end;
$$;

create or replace function public.admin_save_early_access_config(
  p_token text,
  p_gate_enabled boolean,
  p_headline text,
  p_message text,
  p_links jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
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

  insert into public.early_access_config (id, gate_enabled, headline, message, links, updated_at)
  values (
    'default',
    coalesce(p_gate_enabled, false),
    coalesce(nullif(trim(p_headline), ''), 'Akses Privat Cozel — Early Access'),
    coalesce(nullif(trim(p_message), ''), 'Aplikasi ini sedang dalam tahap uji coba terbatas sebelum rilis publik.'),
    coalesce(p_links, '[]'::jsonb),
    now_utc
  )
  on conflict (id) do update set
    gate_enabled = excluded.gate_enabled,
    headline = excluded.headline,
    message = excluded.message,
    links = excluded.links,
    updated_at = excluded.updated_at;

  return jsonb_build_object('ok', true, 'updated_at', now_utc);
end;
$$;

grant execute on function public.get_early_access_public_status() to anon, authenticated;
grant execute on function public.verify_early_access_code(text) to anon, authenticated;
grant execute on function public.check_early_access_grant(text) to anon, authenticated;
grant execute on function public.admin_login(text, text) to anon, authenticated;
grant execute on function public.admin_logout(text) to anon, authenticated;
grant execute on function public.admin_get_early_access_config(text) to anon, authenticated;
grant execute on function public.admin_save_early_access_config(text, boolean, text, text, jsonb) to anon, authenticated;

-- 7. Saved Content Ideation Boards (Strict Per-User Isolation)
create table if not exists public.ideation_boards (
  id text primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  workspace_key text,
  title text not null,
  main_niche text not null default '',
  brand_objective text not null default '',
  status text not null default 'active' check (status in ('active', 'archived')),
  total_ideas integer not null default 0,
  scripted_ideas integer not null default 0,
  tree_data jsonb not null,
  chat_session_id text,
  chat_messages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.ideation_boards
  alter column owner_id set default auth.uid();

create index if not exists idx_ideation_boards_owner_updated
  on public.ideation_boards(owner_id, updated_at desc);

create index if not exists idx_ideation_boards_owner_workspace
  on public.ideation_boards(owner_id, workspace_key);

drop trigger if exists trg_ideation_boards_updated on public.ideation_boards;
create trigger trg_ideation_boards_updated
  before update on public.ideation_boards
  for each row execute function public.set_updated_at();

drop trigger if exists trg_ideation_boards_owner_lock on public.ideation_boards;
create trigger trg_ideation_boards_owner_lock
  before insert or update on public.ideation_boards
  for each row execute function public.enforce_owner_id_integrity();

alter table public.ideation_boards enable row level security;
alter table public.ideation_boards force row level security;

revoke all on public.ideation_boards from anon;
grant select, insert, update, delete on public.ideation_boards to authenticated;

drop policy if exists "ideation_boards_owner_all" on public.ideation_boards;
create policy "ideation_boards_owner_all" on public.ideation_boards
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 8. What's New in Cozel Broadcast Modal & Auto-Purge Image Storage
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

drop trigger if exists trg_app_announcements_updated on public.app_announcements;
create trigger trg_app_announcements_updated
  before update on public.app_announcements
  for each row execute function public.set_updated_at();

alter table public.app_announcements enable row level security;
alter table public.app_announcements force row level security;
revoke all on public.app_announcements from anon, authenticated;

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
    return jsonb_build_object('is_active', false, 'items', '[]'::jsonb);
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


-- ============================================================================
-- Migration 009: Default Once-Per-Broadcast & Updated What's New Behavior
-- ============================================================================
alter table public.app_announcements
  alter column display_mode set default 'once_per_broadcast';

update public.app_announcements
set display_mode = 'once_per_broadcast'
where id = 'default'
  and display_mode = 'always_while_active';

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


-- ============================================================================
-- Migration 010: User Assistant Intro Profile & Personalization (Per User)
-- ============================================================================
alter table public.profiles
  add column if not exists job_role text not null default '';

alter table public.profiles
  add column if not exists usage_goals jsonb not null default '[]'::jsonb;

alter table public.profiles
  add column if not exists assistant_intro_completed boolean not null default false;


-- ============================================================================
-- Migration 011: Content & Account Analytics Audits (Strict Per-User Isolation)
-- ============================================================================
create table if not exists public.content_analytics_audits (
  id text primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  workspace_key text,
  kind text not null check (kind in ('post-audit', 'account-csv', 'pre-publish')),
  title text not null,
  platform text not null check (platform in ('instagram', 'threads', 'linkedin')),
  overall_score integer not null default 0,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.content_analytics_audits
  alter column owner_id set default auth.uid();

create index if not exists idx_content_analytics_owner_updated
  on public.content_analytics_audits(owner_id, updated_at desc);

create index if not exists idx_content_analytics_owner_workspace
  on public.content_analytics_audits(owner_id, workspace_key);

drop trigger if exists trg_content_analytics_updated on public.content_analytics_audits;
create trigger trg_content_analytics_updated
  before update on public.content_analytics_audits
  for each row execute function public.set_updated_at();

drop trigger if exists trg_content_analytics_owner_lock on public.content_analytics_audits;
create trigger trg_content_analytics_owner_lock
  before insert or update on public.content_analytics_audits
  for each row execute function public.enforce_owner_id_integrity();

alter table public.content_analytics_audits enable row level security;
alter table public.content_analytics_audits force row level security;

revoke all on public.content_analytics_audits from anon;
grant select, insert, update, delete on public.content_analytics_audits to authenticated;

drop policy if exists "content_analytics_owner_all" on public.content_analytics_audits;
create policy "content_analytics_owner_all" on public.content_analytics_audits
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);
