import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { guardEdgeRequest } from '../_shared/edgeSecurity.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const guard = guardEdgeRequest(req, { scope: 'upload-asset', maxPerMinute: 60 });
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
    const {
      bucket = 'carousel-assets',
      assetId,
      fileName,
      contentType,
      base64Data,
      projectId,
      assetType = 'image',
    } = body;
    const ownerId = userData.user.id;
    const path = `${ownerId}/${assetId}-${fileName}`;

    const binary = Uint8Array.from(atob(base64Data), (c) => c.charCodeAt(0));
    const { error: uploadErr } = await supabase.storage
      .from(bucket)
      .upload(path, binary, { contentType, upsert: true });

    if (uploadErr) {
      return jsonResponse({ error: uploadErr.message }, 400);
    }

    await supabase.from('user_assets').upsert({
      id: assetId,
      owner_id: ownerId,
      project_id: projectId || null,
      asset_type: assetType,
      file_path: path,
      file_name: fileName,
    });

    const resultPayload = { path };
    guard.saveIdempotentResult(200, resultPayload);
    return jsonResponse(resultPayload);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Upload failed' },
      400
    );
  }
});
