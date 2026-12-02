-- ============================================================
-- 031: Fix Public Read Access (403) on Ideation Share Links
-- ============================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT ON public.ideation_share_links TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.ideation_share_links TO authenticated;

ALTER TABLE public.ideation_share_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ideation_share_links_public_select" ON public.ideation_share_links;
CREATE POLICY "ideation_share_links_public_select"
  ON public.ideation_share_links
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR auth.uid() = owner_id);

CREATE OR REPLACE FUNCTION public.get_public_ideation_share(p_share_token text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id', t.id,
    'plan_id', t.plan_id,
    'brand_id', t.brand_id,
    'brand_name', t.brand_name,
    'title', t.title,
    'share_token', t.share_token,
    'tree_snapshot', t.tree_snapshot,
    'is_active', t.is_active,
    'created_at', t.created_at,
    'updated_at', t.updated_at
  )
  FROM public.ideation_share_links t
  WHERE t.share_token = trim(p_share_token)
    AND t.is_active = true
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_ideation_share(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_ideation_share(text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
