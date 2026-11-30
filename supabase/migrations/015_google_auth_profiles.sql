-- Migration 015: Google OAuth profile enrichment, auth user trigger, and cross-browser sync index
-- Idempotent migration for Cozel Content System Management

alter table public.profiles
  add column if not exists email text,
  add column if not exists avatar_url text;

alter table public.projects
  add column if not exists workspace_key text;

create index if not exists idx_projects_owner_updated
  on public.projects(owner_id, updated_at desc);

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  resolved_name text;
  resolved_avatar text;
begin
  resolved_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Creator'
  );
  resolved_avatar := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'picture'), '')
  );

  insert into public.profiles (id, display_name, email, avatar_url, updated_at)
  values (new.id, resolved_name, new.email, resolved_avatar, timezone('utc'::text, now()))
  on conflict (id) do update
    set display_name = coalesce(nullif(excluded.display_name, ''), public.profiles.display_name),
        email = coalesce(excluded.email, public.profiles.email),
        avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
        updated_at = timezone('utc'::text, now());

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

notify pgrst, 'reload schema';
