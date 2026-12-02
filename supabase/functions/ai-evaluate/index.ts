import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { guardEdgeRequest } from '../_shared/edgeSecurity.ts';
import { callAIProvider, type ProviderName } from '../_shared/providers.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const guard = guardEdgeRequest(req, { scope: 'ai-evaluate', maxPerMinute: 30 });
  if (guard.blockedResponse) return guard.blockedResponse;

  try {
    const body = await req.json();
    const provider = (body.provider || 'gemini') as ProviderName;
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
      model: String(body.model || ''),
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
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Evaluation failed', code: 'REQUEST_FAILED' },
      400
    );
  }
});
