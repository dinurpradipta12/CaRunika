-- ============================================================================
-- Migration 003: Early Access & Administrator Pre-Release Control
-- ============================================================================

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
create policy "early_access_config_read_all" on public.early_access_config
  for select using (true);

drop policy if exists "early_access_config_write_authenticated" on public.early_access_config;
create policy "early_access_config_write_authenticated" on public.early_access_config
  for all to authenticated using (true) with check (true);
