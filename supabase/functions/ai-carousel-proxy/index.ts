import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { guardEdgeRequest } from '../_shared/edgeSecurity.ts';

type ManagedProvider =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'sumopod'
  | 'groq'
  | 'openai-compatible';

interface AdminAiSettingsRow {
  provider: ManagedProvider;
  base_url: string;
  api_key: string;
  default_model: string;
  vision_model: string;
  agent_models: Record<string, string> | null;
}

function defaultBaseUrl(provider: ManagedProvider): string {
  switch (provider) {
    case 'openai':
      return 'https://api.openai.com/v1';
    case 'groq':
      return 'https://api.groq.com/openai/v1';
    case 'sumopod':
      return 'https://ai.sumopod.com/v1';
    case 'anthropic':
      return 'https://api.anthropic.com/v1';
    case 'gemini':
      return 'https://generativelanguage.googleapis.com/v1beta';
    default:
      return 'https://api.openai.com/v1';
  }
}

function pickRecommendedModels(models: string[]): { defaultModel: string; visionModel: string } {
  const preferredDefault = [
    'gpt-4.1-mini',
    'gpt-4o-mini',
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'claude-sonnet-4',
    'claude-3-5-sonnet',
    'llama-3.3-70b',
    'gpt-4.1',
    'gpt-4o',
  ];
  const preferredVision = [
    'gpt-4.1-mini',
    'gpt-4o-mini',
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'claude-sonnet-4',
    'claude-3-5-sonnet',
    'gpt-4o',
    'vision',
  ];

  const matchByPriority = (patterns: string[]) => {
    for (const pat of patterns) {
      const found = models.find((m) => m.toLowerCase().includes(pat));
      if (found) return found;
    }
    return models[0] || '';
  };

  const defaultModel = matchByPriority(preferredDefault);
  const visionModel = matchByPriority(preferredVision) || defaultModel;
  return { defaultModel, visionModel };
}

async function fetchUpstreamModels(settings: AdminAiSettingsRow): Promise<{
  ok: boolean;
  status: number;
  models: string[];
  error?: string;
}> {
  const apiKey = (settings.api_key || '').trim();
  const base = (settings.base_url || defaultBaseUrl(settings.provider)).replace(/\/+$/, '');

  try {
    let resp: Response;
    if (settings.provider === 'gemini') {
      resp = await fetch(`${base}/models?key=${encodeURIComponent(apiKey)}`);
    } else if (settings.provider === 'anthropic') {
      resp = await fetch(`${base}/models`, {
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
      });
    } else {
      resp = await fetch(`${base}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
    }

    if (!resp.ok) {
      return { ok: false, status: resp.status, models: [] };
    }

    const data = await resp.json();
    let models: string[] = [];
    if (settings.provider === 'gemini' && Array.isArray(data?.models)) {
      models = data.models
        .filter((m: { supportedGenerationMethods?: string[] }) =>
          !Array.isArray(m.supportedGenerationMethods) ||
          m.supportedGenerationMethods.includes('generateContent')
        )
        .map((m: { name?: string }) => String(m.name || '').replace(/^models\//, ''))
        .filter(Boolean);
    } else if (Array.isArray(data?.data)) {
      models = data.data
        .map((m: { id?: string }) => String(m.id || '').trim())
        .filter(Boolean);
    }

    models = Array.from(new Set(models)).sort((a, b) => a.localeCompare(b));
    return { ok: true, status: resp.status, models };
  } catch {
    return { ok: false, status: 502, models: [], error: 'Tidak dapat menghubungi endpoint /models provider.' };
  }
}

async function callUpstreamManagedAI(opts: {
  settings: AdminAiSettingsRow;
  model: string;
  systemPrompt: string;
  prompt: string;
  imageDataUrls?: string[];
  maxTokens?: number;
}): Promise<{ ok: true; text: string } | { ok: false; status: number; error: string }> {
  const { settings, model, systemPrompt, prompt, imageDataUrls = [], maxTokens = 4096 } = opts;
  const apiKey = (settings.api_key || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: 'Layanan AI belum dikonfigurasi oleh admin.',
    };
  }

  const base = (settings.base_url || defaultBaseUrl(settings.provider)).replace(/\/+$/, '');

  try {
    if (settings.provider === 'anthropic') {
      const contentParts: Array<Record<string, unknown>> = [];
      for (const dataUrl of imageDataUrls) {
        const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          contentParts.push({
            type: 'image',
            source: { type: 'base64', media_type: match[1], data: match[2] },
          });
        }
      }
      contentParts.push({ type: 'text', text: prompt });

      const resp = await fetch(`${base}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          system: systemPrompt || undefined,
          messages: [{ role: 'user', content: contentParts }],
        }),
      });
      if (!resp.ok) {
        return { ok: false, status: resp.status, error: 'Gagal memproses permintaan AI.' };
      }
      const data = await resp.json();
      const text = Array.isArray(data?.content)
        ? data.content.map((c: { text?: string }) => c?.text || '').join('\n').trim()
        : '';
      return { ok: true, text };
    }

    if (settings.provider === 'gemini') {
      const parts: Array<Record<string, unknown>> = [{ text: prompt }];
      for (const dataUrl of imageDataUrls) {
        const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          parts.push({ inline_data: { mime_type: match[1], data: match[2] } });
        }
      }
      const endpoint = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
          contents: [{ role: 'user', parts }],
          generationConfig: { maxOutputTokens: maxTokens, temperature: 0.7 },
        }),
      });
      if (!resp.ok) {
        return { ok: false, status: resp.status, error: 'Gagal memproses permintaan AI.' };
      }
      const data = await resp.json();
      const text =
        data?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p?.text || '')
          .join('\n')
          .trim() || '';
      return { ok: true, text };
    }

    // OpenAI-compatible (openai, groq, sumopod, openai-compatible)
    const userContent: unknown =
      imageDataUrls.length > 0
        ? [
            { type: 'text', text: prompt },
            ...imageDataUrls.map((url) => ({
              type: 'image_url',
              image_url: { url },
            })),
          ]
        : prompt;

    const messages: Array<{ role: string; content: unknown }> = [];
    if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
    messages.push({ role: 'user', content: userContent });

    const resp = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: maxTokens,
        temperature: 0.7,
      }),
    });

    if (!resp.ok) {
      return { ok: false, status: resp.status, error: 'Gagal memproses permintaan AI.' };
    }
    const data = await resp.json();
    const text = String(data?.choices?.[0]?.message?.content || '').trim();
    return { ok: true, text };
  } catch {
    return { ok: false, status: 502, error: 'Koneksi layanan AI sedang terganggu.' };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const guard = guardEdgeRequest(req, {
      scope: 'ai-carousel-proxy',
      maxPerMinute: 40,
      skipIdempotency: true,
    });
    if (guard.blockedResponse) return guard.blockedResponse;

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return jsonResponse({ error: 'Konfigurasi server belum lengkap.' }, 500);
    }

    const body = await req.json();
    const ALLOWED_ACTIONS = new Set([
      'carousel_generate',
      'carousel_refine_slide',
      'reference_analyze',
      'autopilot_run',
      'quick_script',
      'admin_test_connection',
    ]);
    const action = String(body.action || 'quick_script');
    if (!ALLOWED_ACTIONS.has(action)) {
      return jsonResponse({ error: 'Aksi tidak valid.' }, 400);
    }
    const serviceClient = createClient(supabaseUrl, serviceRoleKey);

    // Fetch decrypted runtime admin AI settings strictly via service_role RPC
    const { data: settingsData, error: settingsErr } = await serviceClient.rpc(
      'get_admin_ai_runtime_config'
    );

    if (settingsErr || !settingsData) {
      return jsonResponse({ error: 'Pengaturan layanan AI belum tersedia.' }, 503);
    }

    const savedSettings = settingsData as AdminAiSettingsRow;

    // Admin-only lightweight connection test (does NOT consume user quota & NEVER echoes api_key)
    if (action === 'admin_test_connection') {
      const adminToken = typeof body.adminToken === 'string' ? body.adminToken.trim() : '';
      let isAdmin = false;

      if (adminToken) {
        const { data: tokenOk } = await serviceClient.rpc('verify_managed_ai_admin_token', {
          p_admin_token: adminToken,
        });
        isAdmin = Boolean(tokenOk);
      }

      if (!isAdmin) {
        const authHeader = req.headers.get('authorization') || '';
        const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
        if (jwt) {
          const userClient = createClient(supabaseUrl, anonKey, {
            global: { headers: { Authorization: `Bearer ${jwt}` } },
          });
          const {
            data: { user },
          } = await userClient.auth.getUser(jwt);
          if (user) {
            const { data: planRow } = await serviceClient
              .from('user_plans')
              .select('role')
              .eq('user_id', user.id)
              .maybeSingle();
            if (planRow?.role === 'admin') isAdmin = true;
          }
        }
      }

      if (!isAdmin) {
        return jsonResponse({ ok: false, connected: false, error: 'Akses admin diperlukan.' }, 403);
      }

      const overrideKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
      const testSettings: AdminAiSettingsRow = {
        provider: (String(body.provider || savedSettings.provider) as ManagedProvider),
        base_url:
          typeof body.baseUrl === 'string' && body.baseUrl.trim()
            ? body.baseUrl.trim()
            : savedSettings.base_url,
        api_key: overrideKey || savedSettings.api_key,
        default_model:
          typeof body.defaultModel === 'string' && body.defaultModel.trim()
            ? body.defaultModel.trim()
            : savedSettings.default_model,
        vision_model: savedSettings.vision_model,
        agent_models: savedSettings.agent_models,
      };

      if (!testSettings.api_key) {
        return jsonResponse(
          { ok: false, connected: false, error: 'API Key belum diisi atau belum tersimpan di database.' },
          400
        );
      }

      const t0 = Date.now();
      const modelsRes = await fetchUpstreamModels(testSettings);

      if (modelsRes.status === 401 || modelsRes.status === 403) {
        return jsonResponse({
          ok: false,
          connected: false,
          latencyMs: Math.max(1, Date.now() - t0),
          error: `HTTP ${modelsRes.status}: API Key ditolak oleh ${testSettings.provider}. Periksa ulang key & Base URL.`,
        });
      }

      if (modelsRes.ok && modelsRes.models.length > 0) {
        const latencyMs = Math.max(1, Date.now() - t0);
        const rec = pickRecommendedModels(modelsRes.models);
        return jsonResponse({
          ok: true,
          connected: true,
          latencyMs,
          models: modelsRes.models,
          recommendedDefaultModel: rec.defaultModel,
          recommendedVisionModel: rec.visionModel,
          message: `Terhubung ke ${testSettings.provider} · ${modelsRes.models.length} model terdeteksi (${latencyMs}ms).`,
        });
      }

      // Fallback lightweight ping when /models is not supported (e.g. 404/405)
      const pingRes = await callUpstreamManagedAI({
        settings: testSettings,
        model: testSettings.default_model,
        systemPrompt: '',
        prompt: 'Reply with OK',
        maxTokens: 8,
      });
      const latencyMs = Math.max(1, Date.now() - t0);

      if (!pingRes.ok) {
        return jsonResponse({
          ok: false,
          connected: false,
          latencyMs,
          error: pingRes.error || `Gagal terhubung ke provider (HTTP ${pingRes.status}).`,
        });
      }

      return jsonResponse({
        ok: true,
        connected: true,
        latencyMs,
        message: `Terhubung ke ${testSettings.provider} (${latencyMs}ms).`,
      });
    }

    const authHeader = req.headers.get('authorization') || '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
    const adminToken = typeof body.adminToken === 'string' ? body.adminToken.trim() : '';

    let userId: string | null = null;
    let isVerifiedAdmin = false;

    if (adminToken) {
      const { data: tokenOk } = await serviceClient.rpc('verify_managed_ai_admin_token', {
        p_admin_token: adminToken,
      });
      isVerifiedAdmin = Boolean(tokenOk);
    }

    if (jwt && jwt !== anonKey) {
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: `Bearer ${jwt}` } },
      });
      const {
        data: { user },
      } = await userClient.auth.getUser(jwt);
      if (user) {
        userId = user.id;
      }
    }

    if (!userId && !isVerifiedAdmin) {
      return jsonResponse({ error: 'Silakan login terlebih dahulu.' }, 401);
    }

    const isCarouselGenerate = Boolean(body.isCarouselGenerate);
    const agentRole = body.agentRole ? String(body.agentRole) : '';
    const systemPrompt = String(body.systemPrompt || '');
    const prompt = String(body.prompt || '');
    if (systemPrompt.length > 16_000 || prompt.length > 32_000) {
      return jsonResponse({ error: 'Ukuran prompt melebihi batas keamanan.' }, 400);
    }
    const imageDataUrls = Array.isArray(body.imageDataUrls)
      ? body.imageDataUrls
          .filter(
            (x: unknown): x is string =>
              typeof x === 'string' &&
              x.length > 0 &&
              x.length <= 1_500_000 &&
              /^data:image\//i.test(x)
          )
          .slice(0, 5)
      : [];

    const settings = savedSettings;
    const roleOverride = agentRole ? settings.agent_models?.[agentRole] : '';
    const resolvedModel =
      (roleOverride && roleOverride.trim()) ||
      (imageDataUrls.length > 0 || action === 'reference_analyze'
        ? settings.vision_model
        : settings.default_model) ||
      settings.default_model;

    let usagePayload = {
      usage_pct: 0,
      carousels_used: 0,
      carousels_limit: null as number | null,
      reset_at: new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString(),
      plan: 'premium',
    };

    if (userId) {
      // Atomically enforce 5-hour quota via service_role RPC for logged-in users
      const { data: quota, error: quotaErr } = await serviceClient.rpc('consume_ai_quota', {
        p_user_id: userId,
        p_action: action,
        p_is_carousel_generate: isCarouselGenerate,
        p_model_used: resolvedModel,
      });

      if (quotaErr || !quota) {
        return jsonResponse({ error: 'Gagal memeriksa kuota pemakaian.' }, 500);
      }

      if (!quota.allowed && !isVerifiedAdmin) {
        return jsonResponse(
          {
            error: 'QUOTA_EXCEEDED',
            reason: quota.reason,
            usage_pct: quota.usage_pct,
            carousels_used: quota.carousels_used,
            carousels_limit: quota.carousels_limit,
            reset_at: quota.reset_at,
            plan: quota.plan,
          },
          429
        );
      }

      usagePayload = {
        usage_pct: quota.usage_pct,
        carousels_used: quota.carousels_used,
        carousels_limit: quota.carousels_limit,
        reset_at: quota.reset_at,
        plan: quota.plan,
      };
    }

    const maxAllowedTokens = usagePayload.plan === 'free' && !isVerifiedAdmin ? 2048 : 4096;
    const requestedMaxTokens = Number(body.maxTokens);
    const resolvedMaxTokens =
      Number.isFinite(requestedMaxTokens) && requestedMaxTokens > 0
        ? Math.min(maxAllowedTokens, Math.max(64, Math.round(requestedMaxTokens)))
        : usagePayload.plan === 'free' && !isVerifiedAdmin
          ? 1800
          : 2400;

    const aiRes = await callUpstreamManagedAI({
      settings,
      model: resolvedModel,
      systemPrompt,
      prompt,
      imageDataUrls,
      maxTokens: resolvedMaxTokens,
    });

    if (!aiRes.ok) {
      return jsonResponse({ error: aiRes.error }, aiRes.status);
    }

    // Return ONLY content + sanitized usage percentages (ZERO provider/model/apiKey leaks)
    return jsonResponse({
      ok: true,
      text: aiRes.text,
      usage: usagePayload,
    });
  } catch {
    return jsonResponse({ error: 'Terjadi kendala saat memproses permintaan.' }, 500);
  }
});
