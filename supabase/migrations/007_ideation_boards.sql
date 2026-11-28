-- ============================================================================
-- Migration 007: Saved Content Ideation Boards (Strict Per-User Isolation)
-- ============================================================================
-- Jalankan di Supabase Dashboard -> SQL Editor -> Run.
-- Idempoten (aman dijalankan berulang kali).

-- 1. Tabel public.ideation_boards untuk menyimpan bagan Content Ideation milik masing-masing user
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

-- 2. Trigger updated_at otomatis & kunci integritas owner_id (cegah akses/manipulasi lintas user)
drop trigger if exists trg_ideation_boards_updated on public.ideation_boards;
create trigger trg_ideation_boards_updated
  before update on public.ideation_boards
  for each row execute function public.set_updated_at();

drop trigger if exists trg_ideation_boards_owner_lock on public.ideation_boards;
create trigger trg_ideation_boards_owner_lock
  before insert or update on public.ideation_boards
  for each row execute function public.enforce_owner_id_integrity();

-- 3. Strict Row-Level Security (hanya pemilik sendiri, anon diblokir total)
alter table public.ideation_boards enable row level security;
alter table public.ideation_boards force row level security;

revoke all on public.ideation_boards from anon;
grant select, insert, update, delete on public.ideation_boards to authenticated;

drop policy if exists "ideation_boards_owner_all" on public.ideation_boards;
create policy "ideation_boards_owner_all" on public.ideation_boards
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);
