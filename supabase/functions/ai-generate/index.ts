import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { guardEdgeRequest } from '../_shared/edgeSecurity.ts';
import {
  callAIProvider,
  getExpectedSecretHint,
  getProviderSecret,
  type ProviderName,
} from '../_shared/providers.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const isHealthCheck = body.action === 'health-check';

    const guard = guardEdgeRequest(req, {
      scope: 'ai-generate',
      maxPerMinute: 30,
      skipRateLimit: isHealthCheck,
      skipIdempotency: isHealthCheck,
    });
    if (guard.blockedResponse) return guard.blockedResponse;

    const provider = (body.provider || 'gemini') as ProviderName;
    const model = String(body.model || '');

    if (isHealthCheck) {
      const hasSecret = Boolean(getProviderSecret(provider));
      const expectedSecretHint = getExpectedSecretHint(provider);
      return jsonResponse({
        configured: hasSecret,
        available: hasSecret,
        provider,
        model,
        message: hasSecret
          ? `${provider.toUpperCase()} aktif & siap digunakan`
          : `Secret belum diisi (${expectedSecretHint})`,
      });
    }

    if (body.action === 'analyze-image') {
      const res = await callAIProvider({
        provider,
        model,
        imageDataUrl: body.imageDataUrl,
        systemPrompt:
          'Return strictly valid JSON with keys: colorPalette (string[]), typographyStyle, composition, spacing, visualMood, designDirection.',
        prompt: `Analyze this visual design reference image for carousel layout direction. User notes: ${body.notes || 'None'}`,
      });
      if (res.error) return jsonResponse({ error: res.error, code: res.code }, res.status || 400);
      const cleaned = (res.text || '').replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
      const parsed = JSON.parse(cleaned);
      guard.saveIdempotentResult(200, parsed);
      return jsonResponse(parsed);
    }

    if (body.action === 'rewrite') {
      const style = String(body.style || 'shorten');
      const tone = String(body.tone || 'Minimalist editorial');
      const sourceText = String(body.text || '');
      const prompt = `Rewrite the following carousel slide copy using style="${style}" and tone="${tone}". Return ONLY the revised text without quotes or commentary.\n\nOriginal:\n${sourceText}`;

      const res = await callAIProvider({ provider, model, prompt });
      if (res.error) {
        return jsonResponse({ error: res.error, code: res.code }, res.status || 400);
      }
      const payload = { text: (res.text || '').trim() };
      guard.saveIdempotentResult(200, payload);
      return jsonResponse(payload);
    }

    if (body.action === 'evaluate') {
      const prompt = `Evaluate this carousel script for audience "${body.audience || 'general creators'}".
Return strictly valid JSON matching:
{
  "overallScore": number,
  "summary": "string",
  "metrics": [
    { "criterion": "Hook strength" | "Storyline coherence" | "Readability" | "Information density" | "Audience relevance" | "CTA relevance" | "Content redundancy", "score": number, "status": "Good" | "Needs Attention" | "Critical Issue", "feedback": "string", "suggestion": "string" }
  ],
  "topRecommendations": ["string"]
}

Carousel JSON:
${JSON.stringify(body.carousel)}`;

      const res = await callAIProvider({
        provider,
        model,
        prompt,
        systemPrompt: 'Return strictly valid JSON.',
      });
      if (res.error) {
        return jsonResponse({ error: res.error, code: res.code }, res.status || 400);
      }
      const cleaned = (res.text || '').replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
      const parsed = JSON.parse(cleaned);
      guard.saveIdempotentResult(200, parsed);
      return jsonResponse(parsed);
    }

    const res = await callAIProvider({
      provider,
      model,
      prompt: String(body.prompt || ''),
      systemPrompt: body.systemPrompt ? String(body.systemPrompt) : undefined,
    });

    if (res.error) {
      return jsonResponse({ error: res.error, code: res.code }, res.status || 400);
    }
    const payload = { text: res.text };
    guard.saveIdempotentResult(200, payload);
    return jsonResponse(payload);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Bad request', code: 'REQUEST_FAILED' },
      400
    );
  }
});
