-- ============================================================================
-- Migration 018: Login Modal Showcase Config (Single Photo / Slideshow)
-- Idempotent migration for Admin-controlled login modal showcase media
-- ============================================================================

create table if not exists public.login_modal_config (
  id text primary key default 'default',
  mode text not null default 'single' check (mode in ('single', 'slideshow')),
  interval_seconds integer not null default 4 check (interval_seconds >= 2 and interval_seconds <= 30),
  headline text not null default 'Bangun sistem kontenmu, satu ide setiap hari',
  subtitle text not null default 'Seluruh deck carousel, brand voice, pipeline, dan ide konten tersimpan aman dan tersinkron lintas browser.',
  badge_title text not null default 'Cozel Content System',
  badge_subtitle text not null default 'AI Studio • Multi-Brand • Client Review & Reels',
  slides jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.login_modal_config enable row level security;
alter table public.login_modal_config force row level security;
revoke all on public.login_modal_config from public, anon, authenticated;

insert into storage.buckets (id, name, public)
values ('announcement-assets', 'announcement-assets', true)
on conflict (id) do update set public = true;

create or replace function public.get_login_modal_config()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  row_data record;
begin
  select *
  into row_data
  from public.login_modal_config
  where id = 'default'
  limit 1;

  if not found then
    return jsonb_build_object(
      'mode', 'single',
      'interval_seconds', 4,
      'headline', 'Bangun sistem kontenmu, satu ide setiap hari',
      'subtitle', 'Seluruh deck carousel, brand voice, pipeline, dan ide konten tersimpan aman dan tersinkron lintas browser.',
      'badge_title', 'Cozel Content System',
      'badge_subtitle', 'AI Studio • Multi-Brand • Client Review & Reels',
      'slides', '[]'::jsonb,
      'updated_at', timezone('utc'::text, now())
    );
  end if;

  return jsonb_build_object(
    'mode', row_data.mode,
    'interval_seconds', row_data.interval_seconds,
    'headline', row_data.headline,
    'subtitle', row_data.subtitle,
    'badge_title', row_data.badge_title,
    'badge_subtitle', row_data.badge_subtitle,
    'slides', coalesce(row_data.slides, '[]'::jsonb),
    'updated_at', row_data.updated_at
  );
end;
$$;

create or replace function public.admin_save_login_modal_config(
  p_token text,
  p_mode text,
  p_interval_seconds integer,
  p_headline text,
  p_subtitle text,
  p_badge_title text,
  p_badge_subtitle text,
  p_slides jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session record;
  now_utc timestamptz := timezone('utc'::text, now());
  clean_mode text := case when lower(trim(coalesce(p_mode, ''))) = 'slideshow' then 'slideshow' else 'single' end;
  clean_interval integer := greatest(2, least(30, coalesce(p_interval_seconds, 4)));
begin
  select token into v_session
  from public.admin_sessions
  where token = trim(coalesce(p_token, ''))
    and expires_at > now_utc
  limit 1;

  if not found then
    raise exception 'Unauthorized admin session';
  end if;

  insert into public.login_modal_config (
    id,
    mode,
    interval_seconds,
    headline,
    subtitle,
    badge_title,
    badge_subtitle,
    slides,
    updated_at
  )
  values (
    'default',
    clean_mode,
    clean_interval,
    coalesce(nullif(trim(p_headline), ''), 'Bangun sistem kontenmu, satu ide setiap hari'),
    coalesce(nullif(trim(p_subtitle), ''), 'Seluruh deck carousel, brand voice, pipeline, dan ide konten tersimpan aman dan tersinkron lintas browser.'),
    coalesce(nullif(trim(p_badge_title), ''), 'Cozel Content System'),
    coalesce(nullif(trim(p_badge_subtitle), ''), 'AI Studio • Multi-Brand • Client Review & Reels'),
    coalesce(p_slides, '[]'::jsonb),
    now_utc
  )
  on conflict (id) do update set
    mode = excluded.mode,
    interval_seconds = excluded.interval_seconds,
    headline = excluded.headline,
    subtitle = excluded.subtitle,
    badge_title = excluded.badge_title,
    badge_subtitle = excluded.badge_subtitle,
    slides = excluded.slides,
    updated_at = excluded.updated_at;

  return jsonb_build_object('ok', true, 'updated_at', now_utc);
end;
$$;

grant execute on function public.get_login_modal_config() to anon, authenticated;
grant execute on function public.admin_save_login_modal_config(text, text, integer, text, text, text, text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
