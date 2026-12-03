-- ============================================================
-- 032: Private Custom Themes (Self-Contained & Ultra-Compact JSONB)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.templates (
  id text PRIMARY KEY,
  owner_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL,
  template_data jsonb NOT NULL,
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.templates
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now());

-- Enforce <= 4KB compact payload per theme so database storage stays ultra-lean (~250-450 bytes/theme)
ALTER TABLE public.templates
  DROP CONSTRAINT IF EXISTS templates_compact_payload_max_4kb;
ALTER TABLE public.templates
  ADD CONSTRAINT templates_compact_payload_max_4kb
  CHECK (octet_length(template_data::text) <= 4096);

CREATE INDEX IF NOT EXISTS idx_templates_category
  ON public.templates(category);

CREATE INDEX IF NOT EXISTS idx_templates_owner
  ON public.templates(owner_id);

CREATE INDEX IF NOT EXISTS idx_templates_owner_updated
  ON public.templates(owner_id, updated_at DESC);

ALTER TABLE public.templates ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.templates TO authenticated;

DROP POLICY IF EXISTS "templates_select_public_or_owner" ON public.templates;
CREATE POLICY "templates_select_public_or_owner"
  ON public.templates
  FOR SELECT
  TO authenticated
  USING (auth.uid() = owner_id OR is_public = true);

DROP POLICY IF EXISTS "templates_write_owner" ON public.templates;
CREATE POLICY "templates_write_owner"
  ON public.templates
  FOR ALL
  TO authenticated
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id AND is_public = false);

NOTIFY pgrst, 'reload schema';
