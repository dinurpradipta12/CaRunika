-- ============================================================================
-- Migration 034: Security Hardening (Storage RLS + Dynamic Fair-Use Quota Caps)
-- Run in Supabase Dashboard -> SQL Editor -> Run.
-- Safe & idempotent (can be re-run multiple times).
-- ============================================================================

-- 1. Harden `payment-proofs` bucket: users can ONLY delete files in their own
--    folder (<auth.uid()>/...), or server-verified admin (`user_plans.role = 'admin'`).
drop policy if exists "payment_proofs_auth_delete" on storage.objects;
create policy "payment_proofs_auth_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'payment-proofs'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.user_plans up
        where up.user_id = auth.uid()
          and up.role = 'admin'
      )
    )
  );

-- 2. Harden `announcement-assets` bucket: ONLY admins (`user_plans.role = 'admin'`)
--    can upload, edit, or delete broadcast announcement images.
drop policy if exists "announcement_assets_auth_insert" on storage.objects;
create policy "announcement_assets_auth_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'announcement-assets'
    and exists (
      select 1
      from public.user_plans up
      where up.user_id = auth.uid()
        and up.role = 'admin'
    )
  );

drop policy if exists "announcement_assets_auth_update" on storage.objects;
create policy "announcement_assets_auth_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'announcement-assets'
    and exists (
      select 1
      from public.user_plans up
      where up.user_id = auth.uid()
        and up.role = 'admin'
    )
  )
  with check (
    bucket_id = 'announcement-assets'
    and exists (
      select 1
      from public.user_plans up
      where up.user_id = auth.uid()
        and up.role = 'admin'
    )
  );

drop policy if exists "announcement_assets_auth_delete" on storage.objects;
create policy "announcement_assets_auth_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'announcement-assets'
    and exists (
      select 1
      from public.user_plans up
      where up.user_id = auth.uid()
        and up.role = 'admin'
    )
  );

-- 3. Dynamic Fair-Use Quota Cap enforcement (reads `_free_credit_limit`,
--    `_free_carousel_limit`, `_premium_credit_limit`, `_window_hours` from
--    `public.admin_ai_settings.action_weights`).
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
  v_window_hours integer;
  v_window interval;
  v_reset_at timestamptz;
  v_next_credits integer;
  v_next_carousels integer;
  v_usage_pct integer;
  v_email text;
begin
  if p_user_id is null then
    return jsonb_build_object('allowed', false, 'reason', 'Sesi pengguna tidak valid.');
  end if;

  select email into v_email from auth.users where id = p_user_id;

  insert into public.user_plans (user_id, user_email, role, plan)
  values (p_user_id, v_email, 'user', 'free')
  on conflict (user_id) do nothing;

  select * into v_row from public.user_plans where user_id = p_user_id for update;

  if v_email is not null and (v_row.user_email is null or v_row.user_email <> v_email) then
    update public.user_plans set user_email = v_email where user_id = p_user_id;
  end if;

  select action_weights into v_weights from public.admin_ai_settings where id = 'default';
  v_window_hours := greatest(1, least(24, coalesce(nullif((v_weights ->> '_window_hours'), '')::integer, 5)));
  v_window := make_interval(hours => v_window_hours);

  if v_row.window_started_at is null or v_row.window_started_at + v_window <= v_now then
    v_row.window_started_at := v_now;
    v_row.credits_used := 0;
    v_row.carousels_used := 0;
  end if;

  v_effective_plan := public._resolve_effective_plan(p_user_id, v_row.plan);
  if v_effective_plan = 'premium' then
    v_credit_limit := greatest(100, coalesce(nullif((v_weights ->> '_premium_credit_limit'), '')::integer, 10000));
    v_carousel_limit := null;
  else
    v_credit_limit := greatest(10, coalesce(nullif((v_weights ->> '_free_credit_limit'), '')::integer, 100));
    v_carousel_limit := greatest(1, coalesce(nullif((v_weights ->> '_free_carousel_limit'), '')::integer, 2));
  end if;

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

  v_reset_at := v_row.window_started_at + v_window;
  v_next_credits := v_row.credits_used + v_cost;
  v_next_carousels := v_row.carousels_used + (case when coalesce(p_is_carousel_generate, false) then 1 else 0 end);

  if v_carousel_limit is not null and coalesce(p_is_carousel_generate, false) and v_row.carousels_used >= v_carousel_limit then
    v_usage_pct := least(100, greatest(0, round((v_row.credits_used::numeric / greatest(1, v_credit_limit)) * 100)::integer));
    return jsonb_build_object(
      'allowed', false,
      'reason', format('Batas %s carousel per %s jam untuk paket Free sudah tercapai.', v_carousel_limit, v_window_hours),
      'usage_pct', greatest(v_usage_pct, 100),
      'carousels_used', v_row.carousels_used,
      'carousels_limit', v_carousel_limit,
      'reset_at', v_reset_at,
      'plan', v_effective_plan
    );
  end if;

  if v_next_credits > v_credit_limit then
    v_usage_pct := least(100, greatest(0, round((v_row.credits_used::numeric / greatest(1, v_credit_limit)) * 100)::integer));
    return jsonb_build_object(
      'allowed', false,
      'reason', case
        when v_effective_plan = 'premium' then format('Kuota pemakaian %s jam sedang penuh. Tunggu hingga waktu reset berikutnya.', v_window_hours)
        else format('Kuota pemakaian %s jam paket Free sudah penuh. Upgrade ke Premium atau tunggu reset.', v_window_hours)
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
  v_weights jsonb;
  v_effective_plan text;
  v_credit_limit integer;
  v_carousel_limit integer;
  v_window_hours integer;
  v_window interval;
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
  select action_weights into v_weights from public.admin_ai_settings where id = 'default';
  v_window_hours := greatest(1, least(24, coalesce(nullif((v_weights ->> '_window_hours'), '')::integer, 5)));
  v_window := make_interval(hours => v_window_hours);

  v_effective_plan := public._resolve_effective_plan(v_uid, v_row.plan);
  if v_effective_plan = 'premium' then
    v_credit_limit := greatest(100, coalesce(nullif((v_weights ->> '_premium_credit_limit'), '')::integer, 10000));
    v_carousel_limit := null;
  else
    v_credit_limit := greatest(10, coalesce(nullif((v_weights ->> '_free_credit_limit'), '')::integer, 100));
    v_carousel_limit := greatest(1, coalesce(nullif((v_weights ->> '_free_carousel_limit'), '')::integer, 2));
  end if;

  if v_row.window_started_at is null or v_row.window_started_at + v_window <= v_now then
    v_credits_used := 0;
    v_carousels_used := 0;
    v_reset_at := v_now + v_window;
  else
    v_credits_used := v_row.credits_used;
    v_carousels_used := v_row.carousels_used;
    v_reset_at := v_row.window_started_at + v_window;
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

revoke all on function public.consume_ai_quota(uuid, text, boolean, text) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, text, boolean, text) to service_role;
revoke all on function public.get_my_ai_usage_status() from public, anon;
grant execute on function public.get_my_ai_usage_status() to authenticated;

notify pgrst, 'reload schema';

-- ============================================================================
-- PENTING: Ganti password default admin segera di SQL Editor (ganti teks password):
--
--   update public.admin_credentials
--   set pass_hash = crypt('PASSWORD_BARU_YANG_KUAT', gen_salt('bf')),
--       updated_at = timezone('utc'::text, now())
--   where username = 'arunika';
--   delete from public.admin_sessions;
-- ============================================================================
