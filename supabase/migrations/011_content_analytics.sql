-- ============================================================================
-- Migration 011: Content & Account Analytics Audits (Strict Per-User Isolation)
-- ============================================================================
-- Jalankan di Supabase Dashboard -> SQL Editor -> Run.
-- Idempoten (aman dijalankan berulang kali).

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
