-- ============================================================================
-- Migration 020: Admin Dashboard 14-Day Time-Series Analytics Upgrade
-- Upgrades `public.admin_get_platform_analytics(p_token text)` to also return
-- daily_series (14 days: new_users, cumulative_users, active_chats,
-- projects_created, content_items) for visual dashboard charts.
-- ============================================================================

create or replace function public.admin_get_platform_analytics(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session record;
  now_utc timestamptz := timezone('utc'::text, now());
  v_start_day timestamptz := date_trunc('day', now_utc) - interval '13 days';
  v_end_day timestamptz := date_trunc('day', now_utc);
  v_users_count integer := 0;
  v_projects_count integer := 0;
  v_brands_count integer := 0;
  v_chat_sessions_24h integer := 0;
  v_ideation_boards integer := 0;
  v_video_scripts integer := 0;
  v_analytics_audits integer := 0;
  v_client_review_links integer := 0;
  v_ea_gate_enabled boolean := false;
  v_ea_links_count integer := 0;
  v_broadcast_active boolean := false;
  v_users jsonb := '[]'::jsonb;
  v_daily_series jsonb := '[]'::jsonb;
  v_projects_sql text;
  v_brands_sql text;
  v_ideations_sql text;
  v_scripts_sql text;
  v_reviews_sql text;
  v_last_project_sql text;
  v_chats_day_sql text;
  v_projects_day_sql text;
  v_ideations_day_sql text;
  v_scripts_day_sql text;
  v_reviews_day_sql text;
begin
  select token into v_session
  from public.admin_sessions
  where token = trim(coalesce(p_token, ''))
    and expires_at > now_utc
  limit 1;

  if not found then
    raise exception 'Unauthorized admin session';
  end if;

  -- Registered permanent users (exclude anonymous guest sessions)
  select count(*)::integer into v_users_count
  from auth.users
  where coalesce(is_anonymous, false) = false;

  if to_regclass('public.projects') is not null then
    execute 'select count(*)::integer from public.projects' into v_projects_count;
  end if;

  if to_regclass('public.brands') is not null then
    execute 'select count(*)::integer from public.brands' into v_brands_count;
  end if;

  if to_regclass('public.chat_sessions') is not null then
    execute 'select count(*)::integer from public.chat_sessions where expires_at > $1'
      into v_chat_sessions_24h
      using now_utc;
  end if;

  if to_regclass('public.ideation_boards') is not null then
    execute 'select count(*)::integer from public.ideation_boards' into v_ideation_boards;
  end if;

  if to_regclass('public.video_scripts') is not null then
    execute 'select count(*)::integer from public.video_scripts' into v_video_scripts;
  end if;

  if to_regclass('public.content_analytics_audits') is not null then
    execute 'select count(*)::integer from public.content_analytics_audits' into v_analytics_audits;
  end if;

  if to_regclass('public.client_review_links') is not null then
    execute 'select count(*)::integer from public.client_review_links' into v_client_review_links;
  end if;

  if to_regclass('public.early_access_config') is not null then
    execute '
      select
        coalesce(gate_enabled, false),
        case when jsonb_typeof(links) = ''array'' then jsonb_array_length(links) else 0 end
      from public.early_access_config
      where id = ''default''
      limit 1
    ' into v_ea_gate_enabled, v_ea_links_count;
  end if;

  if to_regclass('public.app_announcements') is not null then
    execute '
      select coalesce(is_active, false)
      from public.app_announcements
      where id = ''default''
      limit 1
    ' into v_broadcast_active;
  end if;

  v_projects_sql := case
    when to_regclass('public.projects') is not null
      then '(select count(*)::integer from public.projects pr where pr.owner_id = u.id)'
    else '0'
  end;

  v_last_project_sql := case
    when to_regclass('public.projects') is not null
      then '(select max(pr.updated_at) from public.projects pr where pr.owner_id = u.id)'
    else 'null::timestamptz'
  end;

  v_brands_sql := case
    when to_regclass('public.brands') is not null
      then '(select count(*)::integer from public.brands br where br.owner_id = u.id)'
    else '0'
  end;

  v_ideations_sql := case
    when to_regclass('public.ideation_boards') is not null
      then '(select count(*)::integer from public.ideation_boards ib where ib.owner_id = u.id)'
    else '0'
  end;

  v_scripts_sql := case
    when to_regclass('public.video_scripts') is not null
      then '(select count(*)::integer from public.video_scripts vs where vs.owner_id = u.id)'
    else '0'
  end;

  v_reviews_sql := case
    when to_regclass('public.client_review_links') is not null
      then '(select count(*)::integer from public.client_review_links cr where cr.owner_id = u.id)'
    else '0'
  end;

  execute format($q$
    select coalesce(jsonb_agg(row_data), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'id', u.id::text,
        'display_name', coalesce(
          nullif(trim(p.display_name), ''),
          nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
          nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
          nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
          'Creator'
        ),
        'email', coalesce(nullif(trim(p.email), ''), nullif(trim(u.email), ''), '-'),
        'avatar_url', coalesce(
          nullif(trim(p.avatar_url), ''),
          nullif(trim(u.raw_user_meta_data ->> 'avatar_url'), ''),
          nullif(trim(u.raw_user_meta_data ->> 'picture'), '')
        ),
        'created_at', u.created_at,
        'last_sign_in_at', u.last_sign_in_at,
        'last_project_at', %s,
        'projects_count', %s,
        'brands_count', %s,
        'ideations_count', %s,
        'scripts_count', %s,
        'review_links_count', %s
      ) as row_data
      from auth.users u
      left join public.profiles p on p.id = u.id
      where coalesce(u.is_anonymous, false) = false
      order by coalesce(u.last_sign_in_at, p.updated_at, u.created_at) desc nulls last
      limit 100
    ) t
  $q$, v_last_project_sql, v_projects_sql, v_brands_sql, v_ideations_sql, v_scripts_sql, v_reviews_sql)
  into v_users;

  v_chats_day_sql := case
    when to_regclass('public.chat_sessions') is not null
      then '(select count(*)::integer from public.chat_sessions cs where coalesce(cs.updated_at, cs.created_at) >= d.day and coalesce(cs.updated_at, cs.created_at) < d.day + interval ''1 day'')'
    else '0'
  end;

  v_projects_day_sql := case
    when to_regclass('public.projects') is not null
      then '(select count(*)::integer from public.projects pr where pr.created_at >= d.day and pr.created_at < d.day + interval ''1 day'')'
    else '0'
  end;

  v_ideations_day_sql := case
    when to_regclass('public.ideation_boards') is not null
      then '(select count(*)::integer from public.ideation_boards ib where ib.created_at >= d.day and ib.created_at < d.day + interval ''1 day'')'
    else '0'
  end;

  v_scripts_day_sql := case
    when to_regclass('public.video_scripts') is not null
      then '(select count(*)::integer from public.video_scripts vs where vs.created_at >= d.day and vs.created_at < d.day + interval ''1 day'')'
    else '0'
  end;

  v_reviews_day_sql := case
    when to_regclass('public.client_review_links') is not null
      then '(select count(*)::integer from public.client_review_links cr where cr.created_at >= d.day and cr.created_at < d.day + interval ''1 day'')'
    else '0'
  end;

  execute format($ts$
    select coalesce(jsonb_agg(series_row order by day_key), '[]'::jsonb)
    from (
      select
        d.day as day_key,
        jsonb_build_object(
          'date', to_char(d.day at time zone 'UTC', 'YYYY-MM-DD'),
          'new_users', (
            select count(*)::integer
            from auth.users u
            where coalesce(u.is_anonymous, false) = false
              and u.created_at >= d.day
              and u.created_at < d.day + interval '1 day'
          ),
          'cumulative_users', (
            select count(*)::integer
            from auth.users u
            where coalesce(u.is_anonymous, false) = false
              and u.created_at < d.day + interval '1 day'
          ),
          'active_chats', %s,
          'projects_created', %s,
          'content_items', (%s + %s + %s)
        ) as series_row
      from generate_series($1, $2, interval '1 day') as d(day)
    ) s
  $ts$, v_chats_day_sql, v_projects_day_sql, v_ideations_day_sql, v_scripts_day_sql, v_reviews_day_sql)
  into v_daily_series
  using v_start_day, v_end_day;

  return jsonb_build_object(
    'ok', true,
    'collected_at', now_utc,
    'totals', jsonb_build_object(
      'users', coalesce(v_users_count, 0),
      'projects', coalesce(v_projects_count, 0),
      'brands', coalesce(v_brands_count, 0),
      'chat_sessions_24h', coalesce(v_chat_sessions_24h, 0),
      'ideation_boards', coalesce(v_ideation_boards, 0),
      'video_scripts', coalesce(v_video_scripts, 0),
      'analytics_audits', coalesce(v_analytics_audits, 0),
      'client_review_links', coalesce(v_client_review_links, 0),
      'early_access_gate_enabled', coalesce(v_ea_gate_enabled, false),
      'early_access_links_count', coalesce(v_ea_links_count, 0),
      'broadcast_active', coalesce(v_broadcast_active, false)
    ),
    'users', coalesce(v_users, '[]'::jsonb),
    'daily_series', coalesce(v_daily_series, '[]'::jsonb)
  );
end;
$$;

grant execute on function public.admin_get_platform_analytics(text) to anon, authenticated;

notify pgrst, 'reload schema';
