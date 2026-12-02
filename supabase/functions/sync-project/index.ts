import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { guardEdgeRequest } from '../_shared/edgeSecurity.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const guard = guardEdgeRequest(req, { scope: 'sync-project', maxPerMinute: 60 });
  if (guard.blockedResponse) return guard.blockedResponse;

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Missing Authorization header' }, 401);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr || !userData.user) {
      return jsonResponse({ error: 'Unauthorized session' }, 401);
    }

    const body = await req.json();
    const { projectId, expectedCloudUpdatedAt, projectData } = body;

    const { data: existing } = await supabase
      .from('projects')
      .select('id, owner_id, updated_at, project_data')
      .eq('id', projectId)
      .eq('owner_id', userData.user.id)
      .maybeSingle();

    if (existing && existing.owner_id !== userData.user.id) {
      return jsonResponse({ error: 'Cross-user project access denied' }, 403);
    }

    if (existing && expectedCloudUpdatedAt && existing.updated_at !== expectedCloudUpdatedAt) {
      return jsonResponse({
        conflict: true,
        cloudUpdatedAt: existing.updated_at,
        cloudProject: existing.project_data,
      });
    }

    const now = new Date().toISOString();
    const { data: saved, error: upsertErr } = await supabase
      .from('projects')
      .upsert({
        id: projectId,
        owner_id: userData.user.id,
        workspace_key: projectData.ownerId || null,
        brand_id: projectData.brandId || null,
        title: projectData.title || 'Untitled Carousel',
        platform: projectData.platform || 'Instagram',
        width: projectData.width || 1080,
        height: projectData.height || 1350,
        project_data: projectData,
        updated_at: now,
      })
      .select('updated_at')
      .single();

    if (upsertErr) {
      return jsonResponse({ error: upsertErr.message }, 400);
    }

    const resultPayload = {
      conflict: false,
      cloudUpdatedAt: saved.updated_at,
    };
    guard.saveIdempotentResult(200, resultPayload);
    return jsonResponse(resultPayload);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Sync failed' },
      400
    );
  }
});
