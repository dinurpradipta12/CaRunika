-- =============================================================================
-- 029_user_ai_keys_cloud_sync.sql
-- Per-user BYOK AI Provider Keys cloud sync (strict RLS: auth.uid() = user_id)
-- Enables seamless API Key & model availability across PC and Mobile devices
-- for the same authenticated Google account.
-- =============================================================================

create table if not exists public.user_ai_provider_keys (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  api_key text not null,
  verified boolean not null default false,
  verified_at timestamptz,
  models_refreshed_at timestamptz,
  available_models jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);

create index if not exists idx_user_ai_provider_keys_user
  on public.user_ai_provider_keys (user_id, updated_at desc);

alter table public.user_ai_provider_keys enable row level security;

revoke all on public.user_ai_provider_keys from anon;
grant select, insert, update, delete on public.user_ai_provider_keys to authenticated;

drop policy if exists "user_ai_provider_keys_select_own" on public.user_ai_provider_keys;
create policy "user_ai_provider_keys_select_own"
  on public.user_ai_provider_keys
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "user_ai_provider_keys_insert_own" on public.user_ai_provider_keys;
create policy "user_ai_provider_keys_insert_own"
  on public.user_ai_provider_keys
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "user_ai_provider_keys_update_own" on public.user_ai_provider_keys;
create policy "user_ai_provider_keys_update_own"
  on public.user_ai_provider_keys
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "user_ai_provider_keys_delete_own" on public.user_ai_provider_keys;
create policy "user_ai_provider_keys_delete_own"
  on public.user_ai_provider_keys
  for delete
  to authenticated
  using (auth.uid() = user_id);
