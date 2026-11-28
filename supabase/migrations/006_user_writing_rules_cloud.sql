-- ============================================================================
-- Migration 006: Per-User Cloud Sync for Custom Writing Rules & AI Skills
-- ============================================================================
-- Jalankan di Supabase Dashboard -> SQL Editor -> Run.
-- Idempoten (aman dijalankan berulang kali).

-- 1. Tambah kolom writing_rules & ai_skills_config pada public.profiles
alter table public.profiles
  add column if not exists writing_rules text not null default '';

alter table public.profiles
  add column if not exists ai_skills_config jsonb not null default '{}'::jsonb;

-- 2. Pastikan RLS & permission pada public.profiles tetap ketat (hanya milik user sendiri)
alter table public.profiles enable row level security;

revoke all on public.profiles from anon;
grant select, insert, update, delete on public.profiles to authenticated;

drop policy if exists "profiles_owner_all" on public.profiles;
create policy "profiles_owner_all" on public.profiles
  for all to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);
