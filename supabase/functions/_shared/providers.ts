export type ProviderName = 'gemini' | 'openai' | 'grok';

export function getExpectedSecretHint(provider: ProviderName): string {
  if (provider === 'gemini') return 'GEMINI_API_KEY';
  if (provider === 'openai') return 'OPENAI_API_KEY';
  return 'XAI_API_KEY atau GROK_API_KEY';
}

export function getProviderSecret(provider: ProviderName): string {
  if (provider === 'gemini') {
    return Deno.env.get('GEMINI_API_KEY') || Deno.env.get('GOOGLE_API_KEY') || '';
  }
  if (provider === 'openai') {
    return Deno.env.get('OPENAI_API_KEY') || '';
  }
  return Deno.env.get('XAI_API_KEY') || Deno.env.get('GROK_API_KEY') || '';
}

export async function callAIProvider(options: {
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
      error: `Missing ${provider.toUpperCase()} secret on Supabase Edge Functions.`,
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
