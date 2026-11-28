-- Cozel - AI Carousel Development
-- Migration 002: 24-Hour Chat Session Memory & Multi-Session History with Owner RLS

create table if not exists public.chat_sessions (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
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

create index if not exists idx_chat_sessions_owner_updated
  on public.chat_sessions(owner_id, updated_at desc);

create index if not exists idx_chat_sessions_expires_at
  on public.chat_sessions(expires_at);

drop trigger if exists trg_chat_sessions_updated on public.chat_sessions;
create trigger trg_chat_sessions_updated before update on public.chat_sessions
  for each row execute function public.set_updated_at();

alter table public.chat_sessions enable row level security;

drop policy if exists "chat_sessions_owner_all" on public.chat_sessions;
create policy "chat_sessions_owner_all" on public.chat_sessions
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- Optional cleanup function (can be invoked by pg_cron or client prune routine)
create or replace function public.cleanup_expired_chat_sessions()
returns integer
language plpgsql
security definer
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
