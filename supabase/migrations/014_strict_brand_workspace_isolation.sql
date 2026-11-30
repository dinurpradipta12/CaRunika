-- ============================================================================
-- Migration 014: Strict Multi-Brand Workspace Isolation (Brand Scoping)
-- ============================================================================
-- Jalankan di Supabase Dashboard -> SQL Editor -> Run.
-- Idempoten (aman dijalankan berulang kali).
-- Data lama tanpa brand_id (NULL) tetap aman dan otomatis berada di Personal Workspace.

-- 1. Brand scope column on chat_sessions
alter table if exists public.chat_sessions
  add column if not exists brand_id text;

create index if not exists idx_chat_sessions_owner_brand
  on public.chat_sessions(owner_id, brand_id, updated_at desc);

-- 2. Brand scope column on ideation_boards
alter table if exists public.ideation_boards
  add column if not exists brand_id text;

create index if not exists idx_ideation_boards_owner_brand
  on public.ideation_boards(owner_id, brand_id, updated_at desc);

-- 3. Brand scope column on content_analytics_audits
alter table if exists public.content_analytics_audits
  add column if not exists brand_id text;

create index if not exists idx_content_analytics_owner_brand
  on public.content_analytics_audits(owner_id, brand_id, updated_at desc);

-- 4. Brand scope column on client_review_links
alter table if exists public.client_review_links
  add column if not exists brand_id text;

create index if not exists idx_client_review_links_owner_brand
  on public.client_review_links(owner_id, brand_id, updated_at desc);

notify pgrst, 'reload schema';
