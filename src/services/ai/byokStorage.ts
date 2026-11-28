import { AIProviderError, type AIChatTurn } from './types';

export type CloudProviderId =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'grok'
  | 'deepseek'
  | 'groq'
  | 'openrouter'
  | 'mistral';

export interface DiscoveredModelOption {
  id: string;
  label: string;
}

export interface ProviderUsageQuota {
  remainingTokens?: number;
  limitTokens?: number;
  remainingRequests?: number;
  limitRequests?: number;
  remainingCreditsUsd?: number;
  sessionTokensUsed?: number;
  lastPromptTokens?: number;
  lastCompletionTokens?: number;
  note?: string;
  updatedAt: string;
}

export interface StoredProviderRecord {
  apiKey: string;
  verified: boolean;
  verifiedAt?: string;
  availableModels?: DiscoveredModelOption[];
  quota?: ProviderUsageQuota;
}

export interface CloudProviderMeta {
  id: CloudProviderId;
  name: string;
  title: string;
  placeholder: string;
  hint: string;
  defaultModel: string;
}

export const CLOUD_PROVIDER_CATALOG: CloudProviderMeta[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    title: 'Google Gemini API Key',
    placeholder: 'AIza... atau AQ....',
    hint: 'Didapatkan dari Google AI Studio (aistudio.google.com/docs/api-key).',
    defaultModel: 'gemini-3-flash-preview',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    title: 'OpenAI API Key',
    placeholder: 'sk-...',
    hint: 'Didapatkan dari platform.openai.com/api-keys.',
    defaultModel: 'gpt-4.1-mini',
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    title: 'Anthropic Claude API Key',
    placeholder: 'sk-ant-...',
    hint: 'Didapatkan dari console.anthropic.com/settings/keys.',
    defaultModel: 'claude-sonnet-4-20250514',
  },
  {
    id: 'grok',
    name: 'xAI Grok',
    title: 'xAI Grok API Key',
    placeholder: 'xai-...',
    hint: 'Didapatkan dari console.x.ai.',
    defaultModel: 'grok-3-mini',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    title: 'DeepSeek API Key',
    placeholder: 'sk-...',
    hint: 'Didapatkan dari platform.deepseek.com/api_keys.',
    defaultModel: 'deepseek-chat',
  },
  {
    id: 'groq',
    name: 'Groq',
    title: 'Groq API Key',
    placeholder: 'gsk_...',
    hint: 'Didapatkan dari console.groq.com/keys (ultra-fast Llama / Qwen).',
    defaultModel: 'llama-3.3-70b-versatile',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    title: 'OpenRouter API Key',
    placeholder: 'sk-or-...',
    hint: 'Didapatkan dari openrouter.ai/keys (akses multi-model & saldo kredit).',
    defaultModel: 'openai/gpt-4.1-mini',
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    title: 'Mistral AI API Key',
    placeholder: '...',
    hint: 'Didapatkan dari console.mistral.ai/api-keys.',
    defaultModel: 'mistral-large-latest',
  },
];

export const DEFAULT_GEMINI_MODEL = 'gemini-3-flash-preview';

const DEPRECATED_GEMINI_MODEL_MAP: Record<string, string> = {
  'gemini-2.5-pro': 'gemini-3.1-pro-preview',
  'gemini-2.5-pro-preview': 'gemini-3.1-pro-preview',
  'gemini-2.0-flash': DEFAULT_GEMINI_MODEL,
  'gemini-2.0-flash-exp': DEFAULT_GEMINI_MODEL,
  'gemini-2.0-flash-lite': DEFAULT_GEMINI_MODEL,
  'gemini-1.5-pro': 'gemini-3.1-pro-preview',
  'gemini-1.5-flash': DEFAULT_GEMINI_MODEL,
};

export function normalizeGeminiModelId(rawModel?: string): string {
  const clean = (rawModel || '').trim().replace(/^models\//i, '');
  if (!clean) return DEFAULT_GEMINI_MODEL;
  if (DEPRECATED_GEMINI_MODEL_MAP[clean]) return DEPRECATED_GEMINI_MODEL_MAP[clean];
  if (/^gemini-1\./i.test(clean)) return DEFAULT_GEMINI_MODEL;
  return clean;
}

export function isGeminiInteractionsModel(modelId: string): boolean {
  return /^gemini-4/i.test((modelId || '').trim().replace(/^models\//i, ''));
}

export function extractGeminiInteractionText(data: unknown): string {
  const payload = data as {
    output_text?: unknown;
    outputs?: Array<{ type?: string; text?: string; content?: Array<{ type?: string; text?: string }> }>;
    steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  } | null;
  if (!payload) return '';

  if (typeof payload.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text;
  }

  if (Array.isArray(payload.outputs)) {
    const texts: string[] = [];
    for (const out of payload.outputs) {
      if (typeof out?.text === 'string' && out.text) {
        texts.push(out.text);
      } else if (Array.isArray(out?.content)) {
        for (const c of out.content) {
          if (typeof c?.text === 'string' && c.text) texts.push(c.text);
        }
      }
    }
    if (texts.length > 0) return texts.join('\n');
  }

  if (Array.isArray(payload.steps)) {
    const modelTexts: string[] = [];
    for (const step of payload.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (typeof part?.text === 'string' && part.text) modelTexts.push(part.text);
        }
      }
    }
    if (modelTexts.length > 0) return modelTexts.join('\n');
  }

  return String(payload.candidates?.[0]?.content?.parts?.[0]?.text || '');
}

function scoreGeminiModelPriority(id: string): number {
  if (/^gemini-4(?:-hydrogen)?/i.test(id)) return 110;
  if (/^gemini-3(?:\.\d+)?-flash(?:-preview)?$/i.test(id)) return 100;
  if (/^gemini-3\.1-pro(?:-preview)?$/i.test(id)) return 95;
  if (/^gemini-3(?:\.\d+)?-pro(?:-preview)?$/i.test(id)) return 90;
  if (/^gemini-3/i.test(id)) return 85;
  if (/^gemini-2\.5-flash$/i.test(id)) return 60;
  if (/^gemini-2\.5-flash-lite/i.test(id)) return 55;
  return 20;
}

function extractGeminiAvailableModels(payload: unknown): DiscoveredModelOption[] {
  const rawList = (
    payload as {
      models?: Array<{ name?: string; displayName?: string; supportedGenerationMethods?: string[] }>;
    } | null
  )?.models;
  if (!Array.isArray(rawList)) return [];

  const seen = new Set<string>();
  const discovered: Array<DiscoveredModelOption & { priority: number }> = [];

  for (const item of rawList) {
    const rawName = (item?.name || '').trim();
    const id = rawName.replace(/^models\//i, '');
    if (!id.startsWith('gemini-') || seen.has(id)) continue;

    if (
      Array.isArray(item.supportedGenerationMethods) &&
      !item.supportedGenerationMethods.some((m) => m === 'generateContent' || m === 'interactions')
    ) {
      continue;
    }

    if (
      /(embedding|imagen|veo|tts|audio|aqa|bisection|robotics|computer-use|customtools|gemini-1\.|gemini-2\.0|gemini-2\.5-pro|gemini-exp)/i.test(
        id
      )
    ) {
      continue;
    }

    seen.add(id);
    discovered.push({
      id,
      label: (item.displayName || '').trim() || id,
      priority: scoreGeminiModelPriority(id),
    });
  }

  return discovered
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))
    .slice(0, 6)
    .map(({ id, label }) => ({ id, label }));
}

function parseNumericHeader(headers: Headers | undefined, names: string[]): number | undefined {
  if (!headers) return undefined;
  for (const name of names) {
    const raw = headers.get(name);
    if (!raw) continue;
    const num = Number(raw);
    if (Number.isFinite(num) && num >= 0) return num;
  }
  return undefined;
}

function extractQuotaTelemetry(
  headers: Headers | undefined,
  body: unknown,
  prev?: ProviderUsageQuota,
  extra?: { remainingCreditsUsd?: number; note?: string }
): ProviderUsageQuota {
  const remainingTokens = parseNumericHeader(headers, [
    'x-ratelimit-remaining-tokens',
    'anthropic-ratelimit-tokens-remaining',
  ]);
  const limitTokens = parseNumericHeader(headers, [
    'x-ratelimit-limit-tokens',
    'anthropic-ratelimit-tokens-limit',
  ]);
  const remainingRequests = parseNumericHeader(headers, [
    'x-ratelimit-remaining-requests',
    'anthropic-ratelimit-requests-remaining',
  ]);
  const limitRequests = parseNumericHeader(headers, [
    'x-ratelimit-limit-requests',
    'anthropic-ratelimit-requests-limit',
  ]);

  const b = body as {
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
      input_tokens?: number;
      output_tokens?: number;
    };
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      totalTokenCount?: number;
    };
  } | null;

  const promptTokens =
    b?.usage?.prompt_tokens ?? b?.usage?.input_tokens ?? b?.usageMetadata?.promptTokenCount;
  const completionTokens =
    b?.usage?.completion_tokens ?? b?.usage?.output_tokens ?? b?.usageMetadata?.candidatesTokenCount;
  const totalCallTokens =
    b?.usage?.total_tokens ??
    b?.usageMetadata?.totalTokenCount ??
    (promptTokens !== undefined || completionTokens !== undefined
      ? (promptTokens || 0) + (completionTokens || 0)
      : undefined);

  return {
    remainingTokens: remainingTokens ?? prev?.remainingTokens,
    limitTokens: limitTokens ?? prev?.limitTokens,
    remainingRequests: remainingRequests ?? prev?.remainingRequests,
    limitRequests: limitRequests ?? prev?.limitRequests,
    remainingCreditsUsd: extra?.remainingCreditsUsd ?? prev?.remainingCreditsUsd,
    lastPromptTokens: promptTokens ?? prev?.lastPromptTokens,
    lastCompletionTokens: completionTokens ?? prev?.lastCompletionTokens,
    sessionTokensUsed:
      totalCallTokens !== undefined
        ? (prev?.sessionTokensUsed || 0) + totalCallTokens
        : prev?.sessionTokensUsed,
    note: extra?.note ?? prev?.note,
    updatedAt: new Date().toISOString(),
  };
}

const STORAGE_KEY = 'carousel_studio_byok_v1';
const memoryStore = new Map<CloudProviderId, StoredProviderRecord>();

function readStorageMap(): Partial<Record<CloudProviderId, StoredProviderRecord>> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return Object.fromEntries(memoryStore.entries());
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Record<CloudProviderId, StoredProviderRecord>>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStorageMap(next: Partial<Record<CloudProviderId, StoredProviderRecord>>): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Fallback to in-memory map only
    }
  }
}

function notifyKeysUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('carousel:ai-keys-updated'));
  }
}

export function getStoredProviderRecord(provider: CloudProviderId): StoredProviderRecord | null {
  const mem = memoryStore.get(provider);
  if (mem?.apiKey) return mem;
  const stored = readStorageMap()[provider];
  if (stored?.apiKey) {
    memoryStore.set(provider, stored);
    return stored;
  }
  return null;
}

export function getStoredProviderKey(provider: CloudProviderId): string {
  return getStoredProviderRecord(provider)?.apiKey.trim() || '';
}

export function listConnectedProviderRecords(): Array<{
  meta: CloudProviderMeta;
  record: StoredProviderRecord;
}> {
  const out: Array<{ meta: CloudProviderMeta; record: StoredProviderRecord }> = [];
  for (const meta of CLOUD_PROVIDER_CATALOG) {
    const rec = getStoredProviderRecord(meta.id);
    if (rec?.apiKey && rec.verified) {
      out.push({ meta, record: rec });
    }
  }
  return out;
}

export function setStoredProviderRecord(
  provider: CloudProviderId,
  record: StoredProviderRecord
): void {
  const cleanKey = record.apiKey.trim();
  if (!cleanKey) {
    disconnectProviderKey(provider);
    return;
  }
  const cleanRecord: StoredProviderRecord = {
    apiKey: cleanKey,
    verified: Boolean(record.verified),
    verifiedAt: record.verifiedAt,
    availableModels: record.availableModels,
    quota: record.quota,
  };
  memoryStore.set(provider, cleanRecord);
  const current = readStorageMap();
  current[provider] = cleanRecord;
  writeStorageMap(current);
  notifyKeysUpdated();
}

function updateStoredProviderQuota(provider: CloudProviderId, quota: ProviderUsageQuota): void {
  const existing = getStoredProviderRecord(provider);
  if (!existing) return;
  setStoredProviderRecord(provider, {
    ...existing,
    quota,
  });
}

export function disconnectProviderKey(provider: CloudProviderId): void {
  memoryStore.delete(provider);
  const current = readStorageMap();
  delete current[provider];
  writeStorageMap(current);
  notifyKeysUpdated();
}

export function clearAllStoredProviderKeys(): void {
  memoryStore.clear();
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(STORAGE_KEY);
  }
  notifyKeysUpdated();
}

function getOpenAICompatibleBaseUrl(
  provider: Exclude<CloudProviderId, 'gemini' | 'anthropic'>
): string {
  switch (provider) {
    case 'openai':
      return 'https://api.openai.com/v1';
    case 'grok':
      return 'https://api.x.ai/v1';
    case 'deepseek':
      return 'https://api.deepseek.com/v1';
    case 'groq':
      return 'https://api.groq.com/openai/v1';
    case 'openrouter':
      return 'https://openrouter.ai/api/v1';
    case 'mistral':
      return 'https://api.mistral.ai/v1';
  }
}

export async function verifyAndConnectProviderKey(
  provider: CloudProviderId,
  rawKey: string
): Promise<{ ok: boolean; message: string; defaultModel?: string; quota?: ProviderUsageQuota }> {
  const key = rawKey.trim();
  if (!key) {
    return { ok: false, message: 'Masukkan API key terlebih dahulu.' };
  }

  try {
    const existingQuota = getStoredProviderRecord(provider)?.quota;
    let ok = false;
    let errText = '';
    let availableModels: DiscoveredModelOption[] | undefined;
    let quota: ProviderUsageQuota | undefined;

    if (provider === 'gemini') {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
        headers: { 'x-goog-api-key': key },
      });
      ok = res.ok;
      const body = await res.json().catch(() => null);
      if (ok) {
        availableModels = extractGeminiAvailableModels(body);
        quota = extractQuotaTelemetry(res.headers, body, existingQuota, {
          note: `${availableModels.length || 3} model aktif siap dipakai`,
        });
      } else {
        errText = (body as { error?: { message?: string } } | null)?.error?.message || `HTTP ${res.status}`;
      }
    } else if (provider === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/models', {
        headers: {
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
      });
      ok = res.ok;
      const body = await res.json().catch(() => null);
      if (ok) {
        quota = extractQuotaTelemetry(res.headers, body, existingQuota, {
          note: 'Claude API aktif',
        });
      } else {
        errText = (body as { error?: { message?: string } } | null)?.error?.message || `HTTP ${res.status}`;
      }
    } else if (provider === 'openrouter') {
      const res = await fetch('https://openrouter.ai/api/v1/key', {
        headers: { Authorization: `Bearer ${key}` },
      });
      ok = res.ok;
      const body = await res.json().catch(() => null);
      if (ok) {
        const limitRemaining = (body as { data?: { limit_remaining?: number | null } } | null)?.data
          ?.limit_remaining;
        quota = extractQuotaTelemetry(res.headers, body, existingQuota, {
          remainingCreditsUsd: typeof limitRemaining === 'number' ? limitRemaining : undefined,
          note: typeof limitRemaining === 'number' ? 'Saldo OpenRouter terbaca' : 'OpenRouter terhubung',
        });
      } else {
        errText = (body as { error?: { message?: string } } | null)?.error?.message || `HTTP ${res.status}`;
      }
    } else {
      const base = getOpenAICompatibleBaseUrl(provider);
      let res = await fetch(`${base}/models`, {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (provider === 'grok' && (res.status === 404 || res.status === 405)) {
        res = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify({
            model: 'grok-3-mini',
            max_tokens: 1,
            messages: [{ role: 'user', content: 'hi' }],
          }),
        });
      }
      ok = res.ok;
      const body = await res.json().catch(() => null);
      if (ok) {
        quota = extractQuotaTelemetry(res.headers, body, existingQuota);
      } else {
        errText = (body as { error?: { message?: string } } | null)?.error?.message || `HTTP ${res.status}`;
      }
    }

    if (ok) {
      setStoredProviderRecord(provider, {
        apiKey: key,
        verified: true,
        verifiedAt: new Date().toISOString(),
        availableModels,
        quota,
      });
      return {
        ok: true,
        message: 'Terhubung & siap digunakan!',
        defaultModel: availableModels?.[0]?.id,
        quota,
      };
    }

    return {
      ok: false,
      message: errText ? `Ditolak provider (${errText})` : 'API key tidak valid atau ditolak provider.',
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Gagal menghubungi server ${provider.toUpperCase()}: ${err.message}`
          : 'Gagal menghubungi provider AI.',
    };
  }
}

export async function callDirectBrowserAI(options: {
  provider: CloudProviderId;
  apiKey: string;
  model: string;
  turns?: AIChatTurn[];
  prompt?: string;
  systemPrompt?: string;
  imageDataUrl?: string;
}): Promise<string> {
  const { provider, apiKey, model, turns, prompt, systemPrompt, imageDataUrl } = options;
  const key = apiKey.trim();
  if (!key) {
    throw new AIProviderError({
      code: 'API_KEY_MISSING',
      provider,
      message: `API key ${provider.toUpperCase()} belum diisi.`,
      retryable: false,
    });
  }

  const prevQuota = getStoredProviderRecord(provider)?.quota;

  try {
    if (provider === 'gemini') {
      const targetModel = normalizeGeminiModelId(model);

      if (isGeminiInteractionsModel(targetModel)) {
        let interactionInput: unknown;
        if (turns && turns.length > 0) {
          interactionInput =
            turns.length === 1
              ? turns[0].content
              : turns.map((t) => ({
                  role: t.role === 'assistant' ? 'model' : 'user',
                  content: t.content,
                }));
        } else if (imageDataUrl && imageDataUrl.startsWith('data:image/')) {
          const [meta, imgData] = imageDataUrl.split(',');
          const mimeType = meta.replace(/^data:(.*);base64$/, '$1') || 'image/png';
          interactionInput = [
            { type: 'text', text: prompt || '' },
            { type: 'image', mime_type: mimeType, data: imgData || '' },
          ];
        } else {
          interactionInput = prompt || '';
        }

        const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': key,
          },
          body: JSON.stringify({
            model: targetModel,
            system_instruction: systemPrompt || undefined,
            input: interactionInput,
          }),
        });
        const data = await res.json().catch(() => ({}));

        if (res.status === 429) {
          throw new AIProviderError({
            code: 'QUOTA_EXCEEDED',
            provider,
            message: 'Kuota Gemini habis atau rate limit tercapai.',
            retryable: true,
          });
        }
        if (res.status === 401 || res.status === 403) {
          throw new AIProviderError({
            code: 'API_KEY_MISSING',
            provider,
            message: 'API key Gemini tidak valid atau akses ditolak.',
            retryable: false,
          });
        }
        if (!res.ok) {
          throw new AIProviderError({
            code: res.status === 404 ? 'MODEL_UNAVAILABLE' : 'REQUEST_FAILED',
            provider,
            message: data?.error?.message || `Gemini Interactions error (${res.status})`,
            retryable: res.status >= 500,
          });
        }

        updateStoredProviderQuota(provider, extractQuotaTelemetry(res.headers, data, prevQuota));
        return extractGeminiInteractionText(data);
      }

      const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> =
        turns && turns.length > 0
          ? turns.map((t) => ({
              role: t.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: t.content }],
            }))
          : [
              {
                role: 'user',
                parts: [
                  { text: prompt || '' },
                  ...(imageDataUrl && imageDataUrl.startsWith('data:image/')
                    ? [
                        {
                          inline_data: {
                            mime_type:
                              imageDataUrl.split(',')[0].replace(/^data:(.*);base64$/, '$1') ||
                              'image/png',
                            data: imageDataUrl.split(',')[1] || '',
                          },
                        },
                      ]
                    : []),
                ],
              },
            ];

      const requestGeminiGenerateContent = async (modelId: string) => {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          modelId
        )}:generateContent`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': key,
          },
          body: JSON.stringify({
            systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
            contents,
          }),
        });
        const data = await res.json().catch(() => ({}));
        return { res, data };
      };

      let { res, data } = await requestGeminiGenerateContent(targetModel);

      if (!res.ok) {
        const rawErrMsg = String(data?.error?.message || '');
        const suggestedMatch = rawErrMsg.match(/Please update your code to use models\/([a-zA-Z0-9._-]+)/i);
        if (suggestedMatch?.[1] || /is no longer available/i.test(rawErrMsg)) {
          const replacement =
            suggestedMatch?.[1] ||
            (/pro/i.test(targetModel) ? 'gemini-3.1-pro-preview' : DEFAULT_GEMINI_MODEL);
          if (replacement && replacement !== targetModel) {
            ({ res, data } = await requestGeminiGenerateContent(replacement));
          }
        }
      }

      if (res.status === 429) {
        throw new AIProviderError({
          code: 'QUOTA_EXCEEDED',
          provider,
          message: 'Kuota Gemini habis atau rate limit tercapai.',
          retryable: true,
        });
      }
      if (res.status === 401 || res.status === 403) {
        throw new AIProviderError({
          code: 'API_KEY_MISSING',
          provider,
          message: 'API key Gemini tidak valid atau akses ditolak.',
          retryable: false,
        });
      }

      if (!res.ok) {
        throw new AIProviderError({
          code: res.status === 404 ? 'MODEL_UNAVAILABLE' : 'REQUEST_FAILED',
          provider,
          message: data?.error?.message || `Gemini error (${res.status})`,
          retryable: res.status >= 500,
        });
      }

      updateStoredProviderQuota(provider, extractQuotaTelemetry(res.headers, data, prevQuota));
      return String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '');
    }

    if (provider === 'anthropic') {
      const anthropicMessages =
        turns && turns.length > 0
          ? turns.map((t) => ({ role: t.role, content: t.content }))
          : [{ role: 'user', content: prompt || '' }];

      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: model || 'claude-sonnet-4-20250514',
          max_tokens: 4096,
          system: systemPrompt || undefined,
          messages: anthropicMessages,
        }),
      });

      if (res.status === 429) {
        throw new AIProviderError({
          code: 'QUOTA_EXCEEDED',
          provider,
          message: 'Kuota Anthropic Claude habis atau rate limit tercapai.',
          retryable: true,
        });
      }
      if (res.status === 401 || res.status === 403) {
        throw new AIProviderError({
          code: 'API_KEY_MISSING',
          provider,
          message: 'API key Anthropic Claude tidak valid atau akses ditolak.',
          retryable: false,
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new AIProviderError({
          code: res.status === 404 ? 'MODEL_UNAVAILABLE' : 'REQUEST_FAILED',
          provider,
          message: data?.error?.message || `Anthropic error (${res.status})`,
          retryable: res.status >= 500,
        });
      }

      updateStoredProviderQuota(provider, extractQuotaTelemetry(res.headers, data, prevQuota));
      const textPart = Array.isArray(data?.content)
        ? data.content.find((c: { type?: string; text?: string }) => c?.type === 'text')
        : null;
      return String(textPart?.text || '');
    }

    const baseUrl = `${getOpenAICompatibleBaseUrl(provider)}/chat/completions`;
    const meta = CLOUD_PROVIDER_CATALOG.find((m) => m.id === provider);
    const resolvedModel = model || meta?.defaultModel || 'gpt-4.1-mini';
    const historyMessages =
      turns && turns.length > 0
        ? turns.map((t) => ({ role: t.role, content: t.content }))
        : [
            {
              role: 'user' as const,
              content:
                imageDataUrl && imageDataUrl.startsWith('data:image/')
                  ? [
                      { type: 'text', text: prompt || '' },
                      { type: 'image_url', image_url: { url: imageDataUrl } },
                    ]
                  : prompt || '',
            },
          ];

    const res = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: resolvedModel,
        messages: [
          ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
          ...historyMessages,
        ],
        temperature: 0.7,
      }),
    });

    if (res.status === 429) {
      throw new AIProviderError({
        code: 'QUOTA_EXCEEDED',
        provider,
        message: `Kuota ${provider.toUpperCase()} habis atau rate limit tercapai.`,
        retryable: true,
      });
    }
    if (res.status === 401 || res.status === 403) {
      throw new AIProviderError({
        code: 'API_KEY_MISSING',
        provider,
        message: `API key ${provider.toUpperCase()} tidak valid atau ditolak.`,
        retryable: false,
      });
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new AIProviderError({
        code: res.status === 404 ? 'MODEL_UNAVAILABLE' : 'REQUEST_FAILED',
        provider,
        message: data?.error?.message || `${provider.toUpperCase()} error (${res.status})`,
        retryable: res.status >= 500,
      });
    }

    updateStoredProviderQuota(provider, extractQuotaTelemetry(res.headers, data, prevQuota));
    return String(data?.choices?.[0]?.message?.content || '');
  } catch (err) {
    if (err instanceof AIProviderError) throw err;
    throw new AIProviderError({
      code: 'PROVIDER_UNREACHABLE',
      provider,
      message: err instanceof Error ? err.message : `Gagal menghubungi ${provider.toUpperCase()}.`,
      retryable: true,
    });
  }
}
