-- ============================================================================
-- Migration 033: Admin Managed AI Settings, User Plans & 5-Hour Usage Quota
-- Security model:
--   - All 3 tables have RLS enabled and ALL direct privileges REVOKED from
--     `public`, `anon`, and `authenticated`.
--   - Regular users NEVER see admin `api_key`, raw credit counts, or model names.
--   - Edge Function (`ai-carousel-proxy`) calls `consume_ai_quota` & reads
--     `admin_ai_settings` strictly via `service_role`.
--   - Admin RPCs verify `p_admin_token` against active `public.admin_sessions`
--     OR `auth.uid()` having `user_plans.role = 'admin'`.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. User Plans & 5-Hour Quota State (1 row per auth user)
create table if not exists public.user_plans (
  user_id uuid primary key references auth.users(id) on delete cascade,
  user_email text,
  role text not null default 'user' check (role in ('user', 'admin')),
  plan text not null default 'free' check (plan in ('free', 'premium')),
  window_started_at timestamptz,
  credits_used integer not null default 0 check (credits_used >= 0),
  carousels_used integer not null default 0 check (carousels_used >= 0),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_user_plans_plan_role on public.user_plans(plan, role);

-- Idempotent upgrade if public.user_plans already existed with an older schema
alter table public.user_plans add column if not exists user_email text;
alter table public.user_plans add column if not exists role text not null default 'user';
alter table public.user_plans add column if not exists plan text not null default 'free';
alter table public.user_plans add column if not exists window_started_at timestamptz;
alter table public.user_plans add column if not exists credits_used integer not null default 0;
alter table public.user_plans add column if not exists carousels_used integer not null default 0;
alter table public.user_plans add column if not exists updated_at timestamptz not null default timezone('utc'::text, now());

-- Backfill user_email from auth.users for existing rows
update public.user_plans up
set user_email = au.email
from auth.users au
where au.id = up.user_id
  and (up.user_email is null or up.user_email = '');

-- 2. Internal Vault Key (singleton, server-only — used for PGP-at-rest encryption)
create table if not exists public._managed_ai_vault_key (
  id text primary key default 'default',
  secret_key text not null,
  created_at timestamptz not null default timezone('utc'::text, now())
);

alter table public._managed_ai_vault_key enable row level security;
revoke all on table public._managed_ai_vault_key from public, anon, authenticated;

-- 3. Singleton Admin Managed AI Settings (API Key encrypted with pgp_sym_encrypt, NEVER exposed to browser)
create table if not exists public.admin_ai_settings (
  id text primary key default 'default',
  provider text not null default 'openai' check (
    provider in ('openai', 'anthropic', 'gemini', 'sumopod', 'groq', 'openai-compatible')
  ),
  base_url text not null default '',
  api_key text not null default '',
  api_key_encrypted bytea,
  api_key_hint text not null default '',
  default_model text not null default 'gpt-4o-mini',
  vision_model text not null default 'gpt-4o-mini',
  agent_models jsonb not null default '{
    "orchestrator": "",
    "researcher": "",
    "strategist": "",
    "scriptwriter": "",
    "designer": ""
  }'::jsonb,
  action_weights jsonb not null default '{
    "carousel_generate": 50,
    "carousel_refine_slide": 15,
    "reference_analyze": 10,
    "autopilot_run": 60,
    "quick_script": 10
  }'::jsonb,
  updated_at timestamptz not null default timezone('utc'::text, now())
);

-- Idempotent upgrade if earlier version of public.admin_ai_settings already existed
alter table public.admin_ai_settings add column if not exists provider text not null default 'openai';
alter table public.admin_ai_settings add column if not exists base_url text not null default '';
alter table public.admin_ai_settings add column if not exists api_key text not null default '';
alter table public.admin_ai_settings add column if not exists api_key_encrypted bytea;
alter table public.admin_ai_settings add column if not exists api_key_hint text not null default '';
alter table public.admin_ai_settings add column if not exists default_model text not null default 'gpt-4o-mini';
alter table public.admin_ai_settings add column if not exists vision_model text not null default 'gpt-4o-mini';
alter table public.admin_ai_settings add column if not exists agent_models jsonb not null default '{
  "orchestrator": "",
  "researcher": "",
  "strategist": "",
  "scriptwriter": "",
  "designer": ""
}'::jsonb;
alter table public.admin_ai_settings add column if not exists action_weights jsonb not null default '{
  "carousel_generate": 50,
  "carousel_refine_slide": 15,
  "reference_analyze": 10,
  "autopilot_run": 60,
  "quick_script": 10
}'::jsonb;
alter table public.admin_ai_settings add column if not exists updated_at timestamptz not null default timezone('utc'::text, now());

insert into public.admin_ai_settings (id)
values ('default')
on conflict (id) do nothing;

-- Automatically migrate any legacy plaintext api_key to encrypted bytea and wipe plaintext column
do $$
declare
  v_secret text;
  v_legacy text;
begin
  perform set_config('search_path', 'public, extensions', true);

  insert into public._managed_ai_vault_key (id, secret_key)
  values ('default', encode(gen_random_bytes(32), 'hex'))
  on conflict (id) do nothing;

  select secret_key into v_secret from public._managed_ai_vault_key where id = 'default';
  select api_key into v_legacy from public.admin_ai_settings where id = 'default';
  if v_secret is not null and length(coalesce(v_legacy, '')) > 0 then
    update public.admin_ai_settings
    set
      api_key_encrypted = pgp_sym_encrypt(trim(v_legacy), v_secret),
      api_key_hint = case
        when length(trim(v_legacy)) >= 8 then left(trim(v_legacy), 4) || '••••••••' || right(trim(v_legacy), 4)
        else '••••••••'
      end,
      api_key = ''
    where id = 'default';
  end if;
end;
$$;

-- 3. Internal AI Quota Usage Logs (admin observability only)
create table if not exists public.ai_quota_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  action text not null,
  credits_cost integer not null default 0,
  is_carousel_generate boolean not null default false,
  model_used text,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_ai_quota_logs_user_created
  on public.ai_quota_usage_logs(user_id, created_at desc);

-- Idempotent upgrade if public.ai_quota_usage_logs already existed
alter table public.ai_quota_usage_logs add column if not exists action text not null default 'quick_script';
alter table public.ai_quota_usage_logs add column if not exists credits_cost integer not null default 0;
alter table public.ai_quota_usage_logs add column if not exists is_carousel_generate boolean not null default false;
alter table public.ai_quota_usage_logs add column if not exists model_used text;
alter table public.ai_quota_usage_logs add column if not exists created_at timestamptz not null default timezone('utc'::text, now());

-- Lock down direct table access completely
alter table public.user_plans enable row level security;
alter table public.admin_ai_settings enable row level security;
alter table public.ai_quota_usage_logs enable row level security;

revoke all on table public.user_plans from public, anon, authenticated;
revoke all on table public.admin_ai_settings from public, anon, authenticated;
revoke all on table public.ai_quota_usage_logs from public, anon, authenticated;

-- Helper: Verify admin either via active admin_sessions token OR user_plans.role = 'admin'
create or replace function public._is_managed_ai_admin(p_admin_token text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session_valid boolean := false;
  v_role text;
begin
  if p_admin_token is not null and length(trim(p_admin_token)) > 0 then
    if to_regclass('public.admin_sessions') is not null then
      select exists (
        select 1
        from public.admin_sessions s
        where s.token = trim(p_admin_token)
          and s.expires_at > timezone('utc'::text, now())
      ) into v_session_valid;
      if v_session_valid then
        return true;
      end if;
    end if;
  end if;

  if auth.uid() is not null then
    select p.role into v_role
    from public.user_plans p
    where p.user_id = auth.uid();
    if v_role = 'admin' then
      return true;
    end if;
  end if;

  return false;
end;
$$;

revoke all on function public._is_managed_ai_admin(text) from public, anon, authenticated;

-- Service-role helper: verify admin token for Edge Function admin_test_connection
create or replace function public.verify_managed_ai_admin_token(p_admin_token text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  return public._is_managed_ai_admin(p_admin_token);
end;
$$;

revoke all on function public.verify_managed_ai_admin_token(text) from public, anon, authenticated;
grant execute on function public.verify_managed_ai_admin_token(text) to service_role;

-- Service-role ONLY: decrypt runtime AI settings strictly in Edge Function memory
create or replace function public.get_admin_ai_runtime_config()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_cfg public.admin_ai_settings%rowtype;
  v_secret text;
  v_plain_key text := '';
begin
  select * into v_cfg from public.admin_ai_settings where id = 'default';
  select secret_key into v_secret from public._managed_ai_vault_key where id = 'default';

  if v_cfg.api_key_encrypted is not null and v_secret is not null then
    v_plain_key := pgp_sym_decrypt(v_cfg.api_key_encrypted, v_secret);
  elsif length(coalesce(v_cfg.api_key, '')) > 0 then
    v_plain_key := v_cfg.api_key;
  end if;

  return jsonb_build_object(
    'provider', coalesce(v_cfg.provider, 'openai'),
    'base_url', coalesce(v_cfg.base_url, ''),
    'api_key', coalesce(v_plain_key, ''),
    'default_model', coalesce(v_cfg.default_model, 'gpt-4o-mini'),
    'vision_model', coalesce(v_cfg.vision_model, 'gpt-4o-mini'),
    'agent_models', coalesce(v_cfg.agent_models, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.get_admin_ai_runtime_config() from public, anon, authenticated;
grant execute on function public.get_admin_ai_runtime_config() to service_role;

-- Helper: Compute effective plan (honors active Pro subscription if table exists)
create or replace function public._resolve_effective_plan(p_user_id uuid, p_current_plan text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_has_pro boolean := false;
begin
  if p_current_plan = 'premium' then
    return 'premium';
  end if;

  if to_regclass('public.user_subscriptions') is not null then
    execute $q$
      select exists (
        select 1
        from public.user_subscriptions us
        where us.user_id = $1
          and us.status = 'active'
          and us.tier_id <> 'free'
          and (us.expires_at is null or us.expires_at > timezone('utc'::text, now()))
      )
    $q$ into v_has_pro using p_user_id;

    if v_has_pro then
      return 'premium';
    end if;
  end if;

  return 'free';
end;
$$;

revoke all on function public._resolve_effective_plan(uuid, text) from public, anon, authenticated;

-- 4. RPC: consume_ai_quota (service_role ONLY — called by Edge Function ai-carousel-proxy)
create or replace function public.consume_ai_quota(
  p_user_id uuid,
  p_action text,
  p_is_carousel_generate boolean default false,
  p_model_used text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_now timestamptz := timezone('utc'::text, now());
  v_row public.user_plans%rowtype;
  v_weights jsonb;
  v_cost integer;
  v_effective_plan text;
  v_credit_limit integer;
  v_carousel_limit integer;
  v_reset_at timestamptz;
  v_next_credits integer;
  v_next_carousels integer;
  v_usage_pct integer;
  v_email text;
begin
  if p_user_id is null then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'Sesi pengguna tidak valid.'
    );
  end if;

  select email into v_email from auth.users where id = p_user_id;

  insert into public.user_plans (user_id, user_email, role, plan)
  values (p_user_id, v_email, 'user', 'free')
  on conflict (user_id) do nothing;

  select * into v_row
  from public.user_plans
  where user_id = p_user_id
  for update;

  -- Sync email if updated
  if v_email is not null and (v_row.user_email is null or v_row.user_email <> v_email) then
    update public.user_plans set user_email = v_email where user_id = p_user_id;
  end if;

  -- Auto-reset 5-hour window if expired or not started
  if v_row.window_started_at is null or v_row.window_started_at + interval '5 hours' <= v_now then
    v_row.window_started_at := v_now;
    v_row.credits_used := 0;
    v_row.carousels_used := 0;
  end if;

  v_effective_plan := public._resolve_effective_plan(p_user_id, v_row.plan);
  if v_effective_plan = 'premium' then
    v_credit_limit := 10000;
    v_carousel_limit := null;
  else
    v_credit_limit := 100;
    v_carousel_limit := 2;
  end if;

  select action_weights into v_weights
  from public.admin_ai_settings
  where id = 'default';

  v_cost := coalesce(
    nullif((v_weights ->> p_action), '')::integer,
    case p_action
      when 'carousel_generate' then 50
      when 'carousel_refine_slide' then 15
      when 'reference_analyze' then 10
      when 'autopilot_run' then 60
      when 'quick_script' then 10
      else 10
    end
  );
  if v_cost < 0 then v_cost := 0; end if;

  v_reset_at := v_row.window_started_at + interval '5 hours';
  v_next_credits := v_row.credits_used + v_cost;
  v_next_carousels := v_row.carousels_used + (case when coalesce(p_is_carousel_generate, false) then 1 else 0 end);

  -- Enforce Free carousel cap (2 / 5h)
  if v_carousel_limit is not null and coalesce(p_is_carousel_generate, false) and v_row.carousels_used >= v_carousel_limit then
    v_usage_pct := least(100, greatest(0, round((v_row.credits_used::numeric / greatest(1, v_credit_limit)) * 100)::integer));
    return jsonb_build_object(
      'allowed', false,
      'reason', 'Batas 2 carousel per 5 jam untuk paket Free sudah tercapai.',
      'usage_pct', greatest(v_usage_pct, 100),
      'carousels_used', v_row.carousels_used,
      'carousels_limit', v_carousel_limit,
      'reset_at', v_reset_at,
      'plan', v_effective_plan
    );
  end if;

  -- Enforce internal quota window cap
  if v_next_credits > v_credit_limit then
    v_usage_pct := least(100, greatest(0, round((v_row.credits_used::numeric / greatest(1, v_credit_limit)) * 100)::integer));
    return jsonb_build_object(
      'allowed', false,
      'reason', case
        when v_effective_plan = 'premium' then 'Kuota pemakaian 5 jam sedang penuh. Tunggu hingga waktu reset berikutnya.'
        else 'Kuota pemakaian 5 jam paket Free sudah penuh. Upgrade ke Premium atau tunggu reset.'
      end,
      'usage_pct', v_usage_pct,
      'carousels_used', v_row.carousels_used,
      'carousels_limit', v_carousel_limit,
      'reset_at', v_reset_at,
      'plan', v_effective_plan
    );
  end if;

  update public.user_plans
  set
    window_started_at = v_row.window_started_at,
    credits_used = v_next_credits,
    carousels_used = v_next_carousels,
    plan = v_effective_plan,
    updated_at = v_now
  where user_id = p_user_id;

  insert into public.ai_quota_usage_logs (user_id, action, credits_cost, is_carousel_generate, model_used)
  values (p_user_id, p_action, v_cost, coalesce(p_is_carousel_generate, false), p_model_used);

  v_usage_pct := least(100, greatest(0, round((v_next_credits::numeric / greatest(1, v_credit_limit)) * 100)::integer));

  return jsonb_build_object(
    'allowed', true,
    'reason', null,
    'usage_pct', v_usage_pct,
    'carousels_used', v_next_carousels,
    'carousels_limit', v_carousel_limit,
    'reset_at', v_reset_at,
    'plan', v_effective_plan
  );
end;
$$;

revoke all on function public.consume_ai_quota(uuid, text, boolean, text) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, text, boolean, text) to service_role;

-- 5. RPC: get_my_ai_usage_status (authenticated user — NEVER returns raw credits or API key)
create or replace function public.get_my_ai_usage_status()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := timezone('utc'::text, now());
  v_row public.user_plans%rowtype;
  v_effective_plan text;
  v_credit_limit integer;
  v_carousel_limit integer;
  v_usage_pct integer;
  v_reset_at timestamptz;
  v_credits_used integer;
  v_carousels_used integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  insert into public.user_plans (user_id, user_email, role, plan)
  values (v_uid, (select email from auth.users where id = v_uid), 'user', 'free')
  on conflict (user_id) do nothing;

  select * into v_row from public.user_plans where user_id = v_uid;

  v_effective_plan := public._resolve_effective_plan(v_uid, v_row.plan);
  if v_effective_plan = 'premium' then
    v_credit_limit := 10000;
    v_carousel_limit := null;
  else
    v_credit_limit := 100;
    v_carousel_limit := 2;
  end if;

  if v_row.window_started_at is null or v_row.window_started_at + interval '5 hours' <= v_now then
    v_credits_used := 0;
    v_carousels_used := 0;
    v_reset_at := v_now + interval '5 hours';
  else
    v_credits_used := v_row.credits_used;
    v_carousels_used := v_row.carousels_used;
    v_reset_at := v_row.window_started_at + interval '5 hours';
  end if;

  v_usage_pct := least(100, greatest(0, round((v_credits_used::numeric / greatest(1, v_credit_limit)) * 100)::integer));

  return jsonb_build_object(
    'plan', v_effective_plan,
    'role', v_row.role,
    'usage_pct', v_usage_pct,
    'carousels_used', v_carousels_used,
    'carousels_limit', v_carousel_limit,
    'reset_at', v_reset_at
  );
end;
$$;

revoke all on function public.get_my_ai_usage_status() from public, anon;
grant execute on function public.get_my_ai_usage_status() to authenticated;

-- 6. Admin RPC: admin_get_ai_settings (returns masked key hint ONLY, NEVER decrypts or returns api_key)
create or replace function public.admin_get_ai_settings(p_admin_token text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_cfg public.admin_ai_settings%rowtype;
  v_has_key boolean := false;
  v_masked text := '';
  v_users jsonb;
  v_stats jsonb;
  v_now timestamptz := timezone('utc'::text, now());
begin
  if not public._is_managed_ai_admin(p_admin_token) then
    raise exception 'Unauthorized: admin access required';
  end if;

  select * into v_cfg from public.admin_ai_settings where id = 'default';

  v_has_key := (v_cfg.api_key_encrypted is not null) or (length(coalesce(v_cfg.api_key, '')) > 0);
  if length(coalesce(v_cfg.api_key_hint, '')) > 0 then
    v_masked := v_cfg.api_key_hint;
  elsif length(coalesce(v_cfg.api_key, '')) >= 8 then
    v_masked := left(v_cfg.api_key, 4) || '••••••••' || right(v_cfg.api_key, 4);
  elsif v_has_key then
    v_masked := '••••••••';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'user_id', up.user_id,
      'user_email', coalesce(up.user_email, au.email, '—'),
      'role', up.role,
      'plan', public._resolve_effective_plan(up.user_id, up.plan),
      'usage_pct', case
        when up.window_started_at is null or up.window_started_at + interval '5 hours' <= v_now then 0
        when public._resolve_effective_plan(up.user_id, up.plan) = 'premium'
          then least(100, round((up.credits_used::numeric / 10000) * 100)::integer)
        else least(100, round((up.credits_used::numeric / 100) * 100)::integer)
      end,
      'carousels_used', case
        when up.window_started_at is null or up.window_started_at + interval '5 hours' <= v_now then 0
        else up.carousels_used
      end,
      'carousels_limit', case
        when public._resolve_effective_plan(up.user_id, up.plan) = 'premium' then null
        else 2
      end,
      'reset_at', case
        when up.window_started_at is null or up.window_started_at + interval '5 hours' <= v_now then v_now + interval '5 hours'
        else up.window_started_at + interval '5 hours'
      end,
      'updated_at', up.updated_at
    )
    order by up.updated_at desc
  ), '[]'::jsonb)
  into v_users
  from public.user_plans up
  left join auth.users au on au.id = up.user_id;

  select jsonb_build_object(
    'total_users', (select count(*) from public.user_plans),
    'premium_users', (select count(*) from public.user_plans where plan = 'premium'),
    'free_users', (select count(*) from public.user_plans where plan = 'free'),
    'requests_last_5h', (select count(*) from public.ai_quota_usage_logs where created_at >= v_now - interval '5 hours'),
    'carousels_last_24h', (select count(*) from public.ai_quota_usage_logs where is_carousel_generate = true and created_at >= v_now - interval '24 hours')
  ) into v_stats;

  return jsonb_build_object(
    'settings', jsonb_build_object(
      'provider', v_cfg.provider,
      'base_url', v_cfg.base_url,
      'has_api_key', v_has_key,
      'api_key_masked', v_masked,
      'encrypted_at_rest', (v_cfg.api_key_encrypted is not null),
      'default_model', v_cfg.default_model,
      'vision_model', v_cfg.vision_model,
      'agent_models', v_cfg.agent_models,
      'action_weights', v_cfg.action_weights,
      'updated_at', v_cfg.updated_at
    ),
    'users', v_users,
    'stats', v_stats
  );
end;
$$;

revoke all on function public.admin_get_ai_settings(text) from public;
grant execute on function public.admin_get_ai_settings(text) to anon, authenticated;

-- 7. Admin RPC: admin_save_ai_settings (encrypts api_key with pgp_sym_encrypt & wipes plaintext)
create or replace function public.admin_save_ai_settings(
  p_admin_token text,
  p_provider text,
  p_base_url text,
  p_api_key text,
  p_default_model text,
  p_vision_model text,
  p_agent_models jsonb,
  p_action_weights jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_now timestamptz := timezone('utc'::text, now());
  v_secret text;
  v_clean_key text := trim(coalesce(p_api_key, ''));
begin
  if not public._is_managed_ai_admin(p_admin_token) then
    raise exception 'Unauthorized: admin access required';
  end if;

  if p_provider not in ('openai', 'anthropic', 'gemini', 'sumopod', 'groq', 'openai-compatible') then
    raise exception 'Unsupported provider: %', p_provider;
  end if;

  insert into public._managed_ai_vault_key (id, secret_key)
  values ('default', encode(gen_random_bytes(32), 'hex'))
  on conflict (id) do nothing;
  select secret_key into v_secret from public._managed_ai_vault_key where id = 'default';

  insert into public.admin_ai_settings (id) values ('default') on conflict (id) do nothing;

  update public.admin_ai_settings
  set
    provider = p_provider,
    base_url = trim(coalesce(p_base_url, '')),
    api_key = '',
    api_key_encrypted = case
      when length(v_clean_key) > 0 then pgp_sym_encrypt(v_clean_key, v_secret)
      else api_key_encrypted
    end,
    api_key_hint = case
      when length(v_clean_key) >= 8 then left(v_clean_key, 4) || '••••••••' || right(v_clean_key, 4)
      when length(v_clean_key) > 0 then '••••••••'
      else api_key_hint
    end,
    default_model = coalesce(nullif(trim(p_default_model), ''), default_model),
    vision_model = coalesce(nullif(trim(p_vision_model), ''), vision_model),
    agent_models = coalesce(p_agent_models, agent_models),
    action_weights = coalesce(p_action_weights, action_weights),
    updated_at = v_now
  where id = 'default';

  return jsonb_build_object('ok', true, 'encrypted_at_rest', true, 'updated_at', v_now);
end;
$$;

revoke all on function public.admin_save_ai_settings(text, text, text, text, text, text, jsonb, jsonb) from public;
grant execute on function public.admin_save_ai_settings(text, text, text, text, text, text, jsonb, jsonb) to anon, authenticated;

-- 8. Admin RPC: admin_set_user_plan
create or replace function public.admin_set_user_plan(
  p_admin_token text,
  p_user_id uuid,
  p_plan text,
  p_role text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not public._is_managed_ai_admin(p_admin_token) then
    raise exception 'Unauthorized: admin access required';
  end if;

  if p_plan not in ('free', 'premium') then
    raise exception 'Invalid plan';
  end if;

  if p_role is not null and p_role not in ('user', 'admin') then
    raise exception 'Invalid role';
  end if;

  update public.user_plans
  set
    plan = p_plan,
    role = coalesce(p_role, role),
    updated_at = timezone('utc'::text, now())
  where user_id = p_user_id;

  return jsonb_build_object('ok', true, 'user_id', p_user_id, 'plan', p_plan);
end;
$$;

revoke all on function public.admin_set_user_plan(text, uuid, text, text) from public;
grant execute on function public.admin_set_user_plan(text, uuid, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
