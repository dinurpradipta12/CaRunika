const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

type ProviderName = 'gemini' | 'openai' | 'grok';

function getProviderSecret(provider: ProviderName): string {
  if (provider === 'gemini') {
    return Deno.env.get('GEMINI_API_KEY') || Deno.env.get('GOOGLE_API_KEY') || '';
  }
  if (provider === 'openai') {
    return Deno.env.get('OPENAI_API_KEY') || '';
  }
  return Deno.env.get('XAI_API_KEY') || Deno.env.get('GROK_API_KEY') || '';
}

function getExpectedSecretHint(provider: ProviderName): string {
  if (provider === 'gemini') return 'GEMINI_API_KEY';
  if (provider === 'openai') return 'OPENAI_API_KEY';
  return 'XAI_API_KEY atau GROK_API_KEY';
}

async function callAIProvider(options: {
  provider: ProviderName;
  model: string;
  prompt: string;
  systemPrompt?: string;
  imageDataUrl?: string;
}): Promise<{ text?: string; error?: string; code?: string; status?: number }> {
  const { provider, model, prompt, systemPrompt, imageDataUrl } = options;
  const apiKey = getProviderSecret(provider);

  if (!apiKey) {
    return {
      code: 'API_KEY_MISSING',
      status: 401,
      error: `Missing ${provider.toUpperCase()} secret (${getExpectedSecretHint(provider)}) on Supabase Edge Functions.`,
    };
  }

  try {
    if (provider === 'gemini') {
      const targetModel = (model || 'gemini-3-flash-preview').replace(/^models\//i, '');

      if (/^gemini-4/i.test(targetModel)) {
        const interactionInput =
          imageDataUrl && imageDataUrl.startsWith('data:image/')
            ? [
                { type: 'text', text: prompt },
                {
                  type: 'image',
                  mime_type: imageDataUrl.split(',')[0].replace(/^data:(.*);base64$/, '$1') || 'image/png',
                  data: imageDataUrl.split(',')[1] || '',
                },
              ]
            : prompt;

        const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            model: targetModel,
            system_instruction: systemPrompt || undefined,
            input: interactionInput,
          }),
        });
        if (res.status === 429) {
          return { code: 'QUOTA_EXCEEDED', status: 429, error: 'Gemini quota exceeded.' };
        }
        const data = await res.json();
        if (!res.ok) {
          return {
            code: res.status === 404 ? 'MODEL_UNAVAILABLE' : 'REQUEST_FAILED',
            status: res.status,
            error: data?.error?.message || 'Gemini Interactions request failed.',
          };
        }
        let text = typeof data?.output_text === 'string' ? data.output_text : '';
        if (!text && Array.isArray(data?.outputs)) {
          text = data.outputs
            .map((o: { text?: string }) => (typeof o?.text === 'string' ? o.text : ''))
            .filter(Boolean)
            .join('\n');
        }
        if (!text && Array.isArray(data?.steps)) {
          text = data.steps
            .filter((s: { type?: string }) => s?.type === 'model_output')
            .flatMap((s: { content?: Array<{ text?: string }> }) => s.content || [])
            .map((p: { text?: string }) => (typeof p?.text === 'string' ? p.text : ''))
            .filter(Boolean)
            .join('\n');
        }
        return { text };
      }

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        targetModel
      )}:generateContent`;

      const parts: Array<Record<string, unknown>> = [{ text: prompt }];
      if (imageDataUrl && imageDataUrl.startsWith('data:image/')) {
        const [meta, data] = imageDataUrl.split(',');
        const mimeType = meta.replace(/^data:(.*);base64$/, '$1') || 'image/png';
        parts.push({ inline_data: { mime_type: mimeType, data } });
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
          contents: [{ role: 'user', parts }],
        }),
      });

      if (res.status === 429) {
        return { code: 'QUOTA_EXCEEDED', status: 429, error: 'Gemini quota exceeded.' };
      }
      const data = await res.json();
      if (!res.ok) {
        return {
          code: res.status === 404 ? 'MODEL_UNAVAILABLE' : 'REQUEST_FAILED',
          status: res.status,
          error: data?.error?.message || 'Gemini request failed.',
        };
      }
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      return { text };
    }

    const baseUrl =
      provider === 'openai'
        ? 'https://api.openai.com/v1/chat/completions'
        : 'https://api.x.ai/v1/chat/completions';

    const userContent =
      imageDataUrl && imageDataUrl.startsWith('data:image/')
        ? [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: imageDataUrl } },
          ]
        : prompt;

    const messages = [
      ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
      { role: 'user', content: userContent },
    ];

    const res = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: model || (provider === 'openai' ? 'gpt-4.1-mini' : 'grok-3-mini'),
        messages,
        temperature: 0.7,
      }),
    });

    if (res.status === 429) {
      return { code: 'QUOTA_EXCEEDED', status: 429, error: `${provider.toUpperCase()} quota exceeded.` };
    }
    const data = await res.json();
    if (!res.ok) {
      return {
        code: res.status === 404 ? 'MODEL_UNAVAILABLE' : 'REQUEST_FAILED',
        status: res.status,
        error: data?.error?.message || `${provider.toUpperCase()} request failed.`,
      };
    }

    const text = data?.choices?.[0]?.message?.content || '';
    return { text };
  } catch (err) {
    return {
      code: 'PROVIDER_UNREACHABLE',
      status: 502,
      error: err instanceof Error ? err.message : 'Unable to connect to AI provider.',
    };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const provider = (body.provider || 'gemini') as ProviderName;
    const model = String(body.model || '');

    if (body.action === 'health-check') {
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
        systemPrompt: 'Return strictly valid JSON with keys: colorPalette (string[]), typographyStyle, composition, spacing, visualMood, designDirection.',
        prompt: `Analyze this visual design reference image for carousel layout direction. User notes: ${body.notes || 'None'}`,
      });
      if (res.error) return jsonResponse({ error: res.error, code: res.code }, res.status || 400);
      const cleaned = (res.text || '').replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
      return jsonResponse(JSON.parse(cleaned));
    }

    if (body.action === 'rewrite') {
      const style = String(body.style || 'shorten');
      const tone = String(body.tone || 'Minimalist editorial');
      const sourceText = String(body.text || '');
      const prompt = `Rewrite the following carousel slide copy using style="${style}" and tone="${tone}". Return ONLY the revised text without quotes or commentary.\n\nOriginal:\n${sourceText}`;

      const res = await callAIProvider({
        provider,
        model,
        prompt,
      });

      if (res.error) {
        return jsonResponse({ error: res.error, code: res.code }, res.status || 400);
      }
      return jsonResponse({ text: (res.text || '').trim() });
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
      return jsonResponse(JSON.parse(cleaned));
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
    return jsonResponse({ text: res.text });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Bad request', code: 'REQUEST_FAILED' },
      400
    );
  }
});
