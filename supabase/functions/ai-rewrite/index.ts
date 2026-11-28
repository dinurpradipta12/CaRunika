import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { callAIProvider, type ProviderName } from '../_shared/providers.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const provider = (body.provider || 'gemini') as ProviderName;
    const style = String(body.style || 'shorten');
    const tone = String(body.tone || 'Minimalist editorial');
    const sourceText = String(body.text || '');

    const prompt = `Rewrite the following carousel slide copy using style="${style}" and tone="${tone}". Return ONLY the revised text without quotes or commentary.\n\nOriginal:\n${sourceText}`;

    const res = await callAIProvider({
      provider,
      model: String(body.model || ''),
      prompt,
    });

    if (res.error) {
      return jsonResponse({ error: res.error, code: res.code }, res.status || 400);
    }
    return jsonResponse({ text: (res.text || '').trim() });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Rewrite failed', code: 'REQUEST_FAILED' },
      400
    );
  }
});
