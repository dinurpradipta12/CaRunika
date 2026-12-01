-- ============================================================
-- 023: Public View-Only Ideation Whiteboard Share Links
-- ============================================================

CREATE TABLE IF NOT EXISTS public.ideation_share_links (
  id text PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_id text,
  brand_name text,
  plan_id text NOT NULL,
  title text NOT NULL,
  share_token text NOT NULL UNIQUE,
  tree_snapshot jsonb NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ideation_share_links_owner
  ON public.ideation_share_links(owner_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_ideation_share_links_token
  ON public.ideation_share_links(share_token)
  WHERE is_active = true;

ALTER TABLE public.ideation_share_links ENABLE ROW LEVEL SECURITY;

-- Public can view active ideation boards by share token (view-only)
DROP POLICY IF EXISTS "ideation_share_links_public_select" ON public.ideation_share_links;
CREATE POLICY "ideation_share_links_public_select"
  ON public.ideation_share_links
  FOR SELECT
  USING (is_active = true OR auth.uid() = owner_id);

-- Only authenticated owner can create/update/delete their share links
DROP POLICY IF EXISTS "ideation_share_links_owner_insert" ON public.ideation_share_links;
CREATE POLICY "ideation_share_links_owner_insert"
  ON public.ideation_share_links
  FOR INSERT
  WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "ideation_share_links_owner_update" ON public.ideation_share_links;
CREATE POLICY "ideation_share_links_owner_update"
  ON public.ideation_share_links
  FOR UPDATE
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "ideation_share_links_owner_delete" ON public.ideation_share_links;
CREATE POLICY "ideation_share_links_owner_delete"
  ON public.ideation_share_links
  FOR DELETE
  USING (auth.uid() = owner_id);
