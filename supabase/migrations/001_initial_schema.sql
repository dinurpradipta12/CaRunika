-- Carousel Studio — Initial Database Schema, Indexes, Storage Buckets & Owner RLS
-- Safe for anonymous authentication (auth.uid()) without manual login pages.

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
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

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
  owner_id uuid not null references auth.users(id) on delete cascade,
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
create index if not exists idx_projects_owner_updated on public.projects(owner_id, updated_at desc);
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

-- Owner-only RLS policies
create policy "profiles_owner_all" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

create policy "brands_owner_all" on public.brands
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "projects_owner_all" on public.projects
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "project_versions_owner_all" on public.project_versions
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "templates_select_public_or_owner" on public.templates
  for select using (is_public = true or auth.uid() = owner_id);

create policy "templates_write_owner" on public.templates
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "content_library_owner_all" on public.content_library
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "user_assets_owner_all" on public.user_assets
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "user_fonts_owner_all" on public.user_fonts
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "sync_metadata_owner_all" on public.sync_metadata
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- Private Storage Buckets
insert into storage.buckets (id, name, public)
values
  ('carousel-assets', 'carousel-assets', false),
  ('carousel-fonts', 'carousel-fonts', false),
  ('carousel-references', 'carousel-references', false),
  ('carousel-thumbnails', 'carousel-thumbnails', false)
on conflict (id) do nothing;

-- Owner-scoped storage folder RLS: path must start with <auth.uid()>/
create policy "storage_owner_read" on storage.objects
  for select to authenticated
  using (
    bucket_id in ('carousel-assets', 'carousel-fonts', 'carousel-references', 'carousel-thumbnails')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage_owner_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('carousel-assets', 'carousel-fonts', 'carousel-references', 'carousel-thumbnails')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage_owner_update" on storage.objects
  for update to authenticated
  using (
    bucket_id in ('carousel-assets', 'carousel-fonts', 'carousel-references', 'carousel-thumbnails')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage_owner_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('carousel-assets', 'carousel-fonts', 'carousel-references', 'carousel-thumbnails')
    and (storage.foldername(name))[1] = auth.uid()::text
  );
