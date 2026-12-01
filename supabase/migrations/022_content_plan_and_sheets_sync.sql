-- ============================================================================
-- Migration 022: Content Plan & Google Sheets Sync Config (Strict Owner RLS)
-- ============================================================================
-- Jalankan di Supabase Dashboard -> SQL Editor -> Run.
-- Idempoten (aman dijalankan berulang kali).
-- User lain TIDAK DAPAT melihat, membaca, mengubah, atau menghapus data milik user lain.

-- 1. Tabel Content Plan Items (hasil export Phasing & Timeline / custom plan)
create table if not exists public.content_plan_items (
  id text primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  phasing_item_id text,
  brand_id text,
  title text not null,
  pillar text not null default '',
  generic_topic text,
  funnel text,
  format text not null default 'Carousel',
  scheduled_date date,
  status text not null default 'idea'
    check (status in ('idea', 'drafting', 'client_review', 'revision', 'approved', 'scheduled', 'published')),
  preview_url text,
  notes text not null default '',
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.content_plan_items
  alter column owner_id set default auth.uid();

create index if not exists idx_content_plan_items_owner_date
  on public.content_plan_items(owner_id, scheduled_date asc, updated_at desc);

create unique index if not exists idx_content_plan_items_owner_phasing
  on public.content_plan_items(owner_id, coalesce(brand_id, 'default'), phasing_item_id)
  where phasing_item_id is not null;

drop trigger if exists trg_content_plan_items_updated on public.content_plan_items;
create trigger trg_content_plan_items_updated
  before update on public.content_plan_items
  for each row execute function public.set_updated_at();

drop trigger if exists trg_content_plan_items_owner_lock on public.content_plan_items;
create trigger trg_content_plan_items_owner_lock
  before insert or update on public.content_plan_items
  for each row execute function public.enforce_owner_id_integrity();

alter table public.content_plan_items enable row level security;
alter table public.content_plan_items force row level security;

revoke all on public.content_plan_items from anon;
grant select, insert, update, delete on public.content_plan_items to authenticated;

drop policy if exists "content_plan_items_owner_all" on public.content_plan_items;
create policy "content_plan_items_owner_all" on public.content_plan_items
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 2. Tabel Konfigurasi Sync Google Sheets per User & Brand
create table if not exists public.google_sheets_sync_configs (
  id text primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  brand_id text,
  spreadsheet_url text not null default '',
  spreadsheet_id text not null default '',
  sheet_name text not null default 'Content Plan',
  auto_generate_preview_links boolean not null default true,
  last_synced_at timestamptz,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.google_sheets_sync_configs
  alter column owner_id set default auth.uid();

create unique index if not exists idx_gsheets_sync_owner_brand
  on public.google_sheets_sync_configs(owner_id, coalesce(brand_id, 'default'));

drop trigger if exists trg_gsheets_sync_configs_updated on public.google_sheets_sync_configs;
create trigger trg_gsheets_sync_configs_updated
  before update on public.google_sheets_sync_configs
  for each row execute function public.set_updated_at();

drop trigger if exists trg_gsheets_sync_configs_owner_lock on public.google_sheets_sync_configs;
create trigger trg_gsheets_sync_configs_owner_lock
  before insert or update on public.google_sheets_sync_configs
  for each row execute function public.enforce_owner_id_integrity();

alter table public.google_sheets_sync_configs enable row level security;
alter table public.google_sheets_sync_configs force row level security;

revoke all on public.google_sheets_sync_configs from anon;
grant select, insert, update, delete on public.google_sheets_sync_configs to authenticated;

drop policy if exists "google_sheets_sync_configs_owner_all" on public.google_sheets_sync_configs;
create policy "google_sheets_sync_configs_owner_all" on public.google_sheets_sync_configs
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);
