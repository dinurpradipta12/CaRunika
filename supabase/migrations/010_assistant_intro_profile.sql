-- ============================================================================
-- Migration 010: User Assistant Intro Profile & Personalization (Per User)
-- ============================================================================
-- Jalankan di Supabase Dashboard -> SQL Editor -> Run.
-- Idempoten (aman dijalankan berulang kali).

-- 1. Tambah kolom profil per user pada public.profiles
alter table public.profiles
  add column if not exists job_role text not null default '';

alter table public.profiles
  add column if not exists usage_goals jsonb not null default '[]'::jsonb;

alter table public.profiles
  add column if not exists assistant_intro_completed boolean not null default false;
