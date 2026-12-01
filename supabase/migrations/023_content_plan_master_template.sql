-- ============================================================================
-- Migration 023: Content Plan Master Google Sheets Template Config
-- ============================================================================
-- Jalankan di Supabase Dashboard -> SQL Editor -> Run.
-- Idempoten (aman dijalankan berulang kali).
-- Konfigurasi template global hanya dapat diubah oleh Admin (via admin_sessions token),
-- sedangkan user hanya bisa membaca URL template untuk disalin ke Google Drive mereka.

create table if not exists public.content_plan_template_config (
  id text primary key default 'default',
  template_url text not null default 'https://docs.google.com/spreadsheets/d/1n2ja3xmGBbHe1Nav2bvXUflqItPLn5IckRzAVqfPk-o/edit?usp=sharing',
  default_sheet_name text not null default 'Linkedin Content Plan',
  available_sheets jsonb not null default '["Linkedin Content Plan"]'::jsonb,
  version_label text not null default 'v1.0',
  update_notes text not null default 'Template awal LinkedIn Content Plan (kolom B10:G).',
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.content_plan_template_config enable row level security;
alter table public.content_plan_template_config force row level security;
revoke all on public.content_plan_template_config from public, anon, authenticated;

insert into public.content_plan_template_config (
  id,
  template_url,
  default_sheet_name,
  available_sheets,
  version_label,
  update_notes
) values (
  'default',
  'https://docs.google.com/spreadsheets/d/1n2ja3xmGBbHe1Nav2bvXUflqItPLn5IckRzAVqfPk-o/edit?usp=sharing',
  'Linkedin Content Plan',
  '["Linkedin Content Plan"]'::jsonb,
  'v1.0',
  'Template awal LinkedIn Content Plan (kolom B10:G).'
)
on conflict (id) do nothing;

create or replace function public.get_content_plan_template_config()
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
  from public.content_plan_template_config
  where id = 'default'
  limit 1;

  if not found then
    return jsonb_build_object(
      'template_url', 'https://docs.google.com/spreadsheets/d/1n2ja3xmGBbHe1Nav2bvXUflqItPLn5IckRzAVqfPk-o/edit?usp=sharing',
      'default_sheet_name', 'Linkedin Content Plan',
      'available_sheets', '["Linkedin Content Plan"]'::jsonb,
      'version_label', 'v1.0',
      'update_notes', 'Template awal LinkedIn Content Plan (kolom B10:G).',
      'updated_at', timezone('utc'::text, now())
    );
  end if;

  return jsonb_build_object(
    'template_url', row_data.template_url,
    'default_sheet_name', row_data.default_sheet_name,
    'available_sheets', coalesce(row_data.available_sheets, '["Linkedin Content Plan"]'::jsonb),
    'version_label', row_data.version_label,
    'update_notes', row_data.update_notes,
    'updated_at', row_data.updated_at
  );
end;
$$;

create or replace function public.admin_save_content_plan_template_config(
  p_token text,
  p_template_url text,
  p_default_sheet_name text,
  p_available_sheets jsonb,
  p_version_label text,
  p_update_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session record;
  now_utc timestamptz := timezone('utc'::text, now());
  clean_url text := nullif(trim(coalesce(p_template_url, '')), '');
  clean_sheet text := coalesce(nullif(trim(coalesce(p_default_sheet_name, '')), ''), 'Linkedin Content Plan');
  clean_version text := coalesce(nullif(trim(coalesce(p_version_label, '')), ''), 'v1.0');
  clean_notes text := trim(coalesce(p_update_notes, ''));
begin
  select token into v_session
  from public.admin_sessions
  where token = trim(coalesce(p_token, ''))
    and expires_at > now_utc
  limit 1;

  if not found then
    raise exception 'Unauthorized: admin session invalid or expired';
  end if;

  if clean_url is null then
    clean_url := 'https://docs.google.com/spreadsheets/d/1n2ja3xmGBbHe1Nav2bvXUflqItPLn5IckRzAVqfPk-o/edit?usp=sharing';
  end if;

  insert into public.content_plan_template_config (
    id,
    template_url,
    default_sheet_name,
    available_sheets,
    version_label,
    update_notes,
    updated_at
  ) values (
    'default',
    clean_url,
    clean_sheet,
    coalesce(p_available_sheets, jsonb_build_array(clean_sheet)),
    clean_version,
    clean_notes,
    now_utc
  )
  on conflict (id) do update set
    template_url = excluded.template_url,
    default_sheet_name = excluded.default_sheet_name,
    available_sheets = excluded.available_sheets,
    version_label = excluded.version_label,
    update_notes = excluded.update_notes,
    updated_at = now_utc;

  return public.get_content_plan_template_config();
end;
$$;

revoke all on function public.get_content_plan_template_config() from public;
grant execute on function public.get_content_plan_template_config() to anon, authenticated;

revoke all on function public.admin_save_content_plan_template_config(text, text, text, jsonb, text, text) from public;
grant execute on function public.admin_save_content_plan_template_config(text, text, text, jsonb, text, text) to anon, authenticated;
