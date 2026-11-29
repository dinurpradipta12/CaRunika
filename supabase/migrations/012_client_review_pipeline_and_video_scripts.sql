-- ============================================================================
-- Migration 012: Client Review Link, Content Pipeline & Mode Script Reels/TikTok
-- ============================================================================
-- Jalankan di Supabase Dashboard -> SQL Editor -> Run.
-- Idempoten (aman dijalankan berulang kali).

-- 1. Pipeline columns on existing projects table
alter table public.projects
  add column if not exists pipeline_stage text not null default 'drafting'
    check (pipeline_stage in ('idea', 'drafting', 'client_review', 'revision', 'approved', 'scheduled', 'published')),
  add column if not exists scheduled_date date,
  add column if not exists client_name text;

create index if not exists idx_projects_owner_pipeline
  on public.projects(owner_id, pipeline_stage, scheduled_date);

-- 2. Public-shareable Client Review Links (Strict Owner Isolation for CRUD; Token RPC for external clients)
create table if not exists public.client_review_links (
  id text primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id text not null,
  project_title text not null,
  brand_name text,
  platform text not null default 'Instagram',
  aspect_ratio text not null default '4:5',
  share_token text not null unique,
  review_status text not null default 'pending' check (review_status in ('pending', 'changes_requested', 'approved')),
  is_active boolean not null default true,
  allow_comments boolean not null default true,
  slides_snapshot jsonb not null default '[]'::jsonb,
  caption text,
  hashtags jsonb not null default '[]'::jsonb,
  expires_at timestamptz,
  last_reviewed_at timestamptz,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.client_review_links
  alter column owner_id set default auth.uid();

create index if not exists idx_client_review_links_owner
  on public.client_review_links(owner_id, updated_at desc);

create index if not exists idx_client_review_links_token
  on public.client_review_links(share_token)
  where is_active = true;

drop trigger if exists trg_client_review_links_updated on public.client_review_links;
create trigger trg_client_review_links_updated
  before update on public.client_review_links
  for each row execute function public.set_updated_at();

drop trigger if exists trg_client_review_links_owner_lock on public.client_review_links;
create trigger trg_client_review_links_owner_lock
  before insert or update on public.client_review_links
  for each row execute function public.enforce_owner_id_integrity();

alter table public.client_review_links enable row level security;
alter table public.client_review_links force row level security;

revoke all on public.client_review_links from anon;
grant select, insert, update, delete on public.client_review_links to authenticated;

drop policy if exists "client_review_links_owner_all" on public.client_review_links;
create policy "client_review_links_owner_all" on public.client_review_links
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 3. Client Review Comments & Approval History
create table if not exists public.client_review_comments (
  id text primary key,
  review_link_id text not null references public.client_review_links(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  slide_index integer,
  reviewer_name text not null default 'Klien',
  decision text not null default 'comment' check (decision in ('comment', 'changes_requested', 'approved')),
  comment text not null default '',
  is_resolved boolean not null default false,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_client_review_comments_link
  on public.client_review_comments(review_link_id, created_at asc);

alter table public.client_review_comments enable row level security;
alter table public.client_review_comments force row level security;

revoke all on public.client_review_comments from anon;
grant select, insert, update, delete on public.client_review_comments to authenticated;

drop policy if exists "client_review_comments_owner_all" on public.client_review_comments;
create policy "client_review_comments_owner_all" on public.client_review_comments
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 4. Secure Token RPCs for Client Review Page (no creator login required for client reviewers)
create or replace function public.get_client_review_by_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.client_review_links%rowtype;
  v_comments jsonb;
begin
  select * into v_link
  from public.client_review_links
  where share_token = trim(coalesce(p_token, ''))
    and is_active = true
    and (expires_at is null or expires_at > timezone('utc'::text, now()))
  limit 1;

  if not found then
    return jsonb_build_object('found', false);
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'reviewLinkId', c.review_link_id,
        'slideIndex', c.slide_index,
        'reviewerName', c.reviewer_name,
        'decision', c.decision,
        'comment', c.comment,
        'isResolved', c.is_resolved,
        'createdAt', c.created_at
      )
      order by c.created_at asc
    ),
    '[]'::jsonb
  )
  into v_comments
  from public.client_review_comments c
  where c.review_link_id = v_link.id;

  return jsonb_build_object(
    'found', true,
    'link', jsonb_build_object(
      'id', v_link.id,
      'projectId', v_link.project_id,
      'projectTitle', v_link.project_title,
      'brandName', v_link.brand_name,
      'platform', v_link.platform,
      'aspectRatio', v_link.aspect_ratio,
      'shareToken', v_link.share_token,
      'reviewStatus', v_link.review_status,
      'isActive', v_link.is_active,
      'allowComments', v_link.allow_comments,
      'slidesSnapshot', v_link.slides_snapshot,
      'caption', v_link.caption,
      'hashtags', v_link.hashtags,
      'expiresAt', v_link.expires_at,
      'lastReviewedAt', v_link.last_reviewed_at,
      'createdAt', v_link.created_at,
      'updatedAt', v_link.updated_at
    ),
    'comments', v_comments
  );
end;
$$;

revoke all on function public.get_client_review_by_token(text) from public;
grant execute on function public.get_client_review_by_token(text) to anon, authenticated;

create or replace function public.submit_client_review_feedback(
  p_token text,
  p_reviewer_name text,
  p_decision text,
  p_slide_index integer default null,
  p_comment text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.client_review_links%rowtype;
  v_clean_decision text;
  v_clean_name text;
  v_clean_comment text;
  v_comment_id text;
  v_now timestamptz := timezone('utc'::text, now());
  v_next_status text;
begin
  select * into v_link
  from public.client_review_links
  where share_token = trim(coalesce(p_token, ''))
    and is_active = true
    and (expires_at is null or expires_at > v_now)
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Link review tidak ditemukan atau sudah tidak aktif.');
  end if;

  v_clean_decision := case
    when p_decision in ('comment', 'changes_requested', 'approved') then p_decision
    else 'comment'
  end;

  if v_clean_decision = 'comment' and not v_link.allow_comments then
    return jsonb_build_object('ok', false, 'error', 'Komentar pada link review ini sedang dinonaktifkan.');
  end if;

  v_clean_name := coalesce(nullif(left(trim(coalesce(p_reviewer_name, '')), 80), ''), 'Klien');
  v_clean_comment := left(trim(coalesce(p_comment, '')), 2000);
  if v_clean_comment = '' and v_clean_decision = 'approved' then
    v_clean_comment := 'Konten disetujui untuk tayang.';
  elsif v_clean_comment = '' and v_clean_decision = 'changes_requested' then
    v_clean_comment := 'Mohon dilakukan revisi pada catatan berikut.';
  end if;

  if v_clean_comment = '' then
    return jsonb_build_object('ok', false, 'error', 'Tulis komentar terlebih dahulu.');
  end if;

  v_comment_id := 'crc_' || replace(gen_random_uuid()::text, '-', '');

  insert into public.client_review_comments (
    id, review_link_id, owner_id, slide_index, reviewer_name, decision, comment, is_resolved, created_at
  ) values (
    v_comment_id, v_link.id, v_link.owner_id, p_slide_index, v_clean_name, v_clean_decision, v_clean_comment, false, v_now
  );

  v_next_status := case
    when v_clean_decision = 'approved' then 'approved'
    when v_clean_decision = 'changes_requested' then 'changes_requested'
    else v_link.review_status
  end;

  update public.client_review_links
  set review_status = v_next_status,
      last_reviewed_at = v_now,
      updated_at = v_now
  where id = v_link.id;

  return jsonb_build_object(
    'ok', true,
    'reviewStatus', v_next_status,
    'comment', jsonb_build_object(
      'id', v_comment_id,
      'reviewLinkId', v_link.id,
      'slideIndex', p_slide_index,
      'reviewerName', v_clean_name,
      'decision', v_clean_decision,
      'comment', v_clean_comment,
      'isResolved', false,
      'createdAt', v_now
    )
  );
end;
$$;

revoke all on function public.submit_client_review_feedback(text, text, text, integer, text) from public;
grant execute on function public.submit_client_review_feedback(text, text, text, integer, text) to anon, authenticated;

-- 5. Mode Script Reels / TikTok / Shorts (Strict Per-User Isolation)
create table if not exists public.video_scripts (
  id text primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  brand_id text,
  brand_name text,
  source_project_id text,
  title text not null,
  topic text not null default '',
  platform text not null default 'reels' check (platform in ('reels', 'tiktok', 'shorts')),
  duration_target text not null default '30s' check (duration_target in ('15s', '30s', '45s', '60s', '90s')),
  style text not null default 'talking-head',
  pipeline_stage text not null default 'drafting'
    check (pipeline_stage in ('idea', 'drafting', 'client_review', 'revision', 'approved', 'scheduled', 'published')),
  scheduled_date date,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.video_scripts
  alter column owner_id set default auth.uid();

create index if not exists idx_video_scripts_owner_updated
  on public.video_scripts(owner_id, updated_at desc);

create index if not exists idx_video_scripts_owner_pipeline
  on public.video_scripts(owner_id, pipeline_stage, scheduled_date);

drop trigger if exists trg_video_scripts_updated on public.video_scripts;
create trigger trg_video_scripts_updated
  before update on public.video_scripts
  for each row execute function public.set_updated_at();

drop trigger if exists trg_video_scripts_owner_lock on public.video_scripts;
create trigger trg_video_scripts_owner_lock
  before insert or update on public.video_scripts
  for each row execute function public.enforce_owner_id_integrity();

alter table public.video_scripts enable row level security;
alter table public.video_scripts force row level security;

revoke all on public.video_scripts from anon;
grant select, insert, update, delete on public.video_scripts to authenticated;

drop policy if exists "video_scripts_owner_all" on public.video_scripts;
create policy "video_scripts_owner_all" on public.video_scripts
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);
