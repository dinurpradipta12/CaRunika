-- ============================================================================
-- Migration 004: Security Hardening (Early Access RPCs & Server Admin Auth)
-- ============================================================================
create extension if not exists "pgcrypto";

-- Ensure helper exists & lock down direct table access on early_access_config
alter table public.early_access_config enable row level security;

drop policy if exists "early_access_config_read_all" on public.early_access_config;
drop policy if exists "early_access_config_write_authenticated" on public.early_access_config;

revoke all on public.early_access_config from public, anon, authenticated;

-- 12. Private server-side admin credentials & sessions (never exposed to REST)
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

-- Harden expired chat session cleanup function against public anon calls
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

-- Public Early Access Status (NEVER returns invite links or codes)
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

-- Verify and consume a single Early Access code server-side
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

-- Re-check whether an existing stored grant code is still active (never exposes other codes)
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

-- Server-side Admin Login (verifies bcrypt hash, creates 4h opaque session token)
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

  -- Prune stale expired sessions opportunistically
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
