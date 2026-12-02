import { aiRequestRateLimiter, globalIdempotencyGuard } from '@/lib/infra';
import { getCurrentPermanentUser, getSupabaseClient } from '@/services/supabase/client';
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
  badge?: string;
  tier?: 'free' | 'paid';
  apiMode?: 'generateContent' | 'interactions';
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
  modelsRefreshedAt?: string;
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
  const clean = (modelId || '').trim().replace(/^models\//i, '');
  if (!clean) return false;
  if (/^gemini-([4-9]|\d{2,})\b/i.test(clean)) return true;
  const stored = getStoredProviderRecord('gemini')?.availableModels?.find((m) => m.id === clean);
  return stored?.apiMode === 'interactions';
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
  const verMatch = id.match(/^gemini-(\d+)(?:\.(\d+))?/i);
  if (verMatch) {
    const major = Number(verMatch[1]);
    const minor = Number(verMatch[2] || 0);
    if (major >= 4) {
      const tierBonus = /pro/i.test(id) ? 8 : /flash|hydrogen|neon/i.test(id) ? 5 : 2;
      return major * 100 + minor * 10 + tierBonus;
    }
  }
  if (/^gemini-3(?:\.\d+)?-flash(?:-preview)?$/i.test(id)) return 100;
  if (/^gemini-3\.1-pro(?:-preview)?$/i.test(id)) return 95;
  if (/^gemini-3(?:\.\d+)?-pro(?:-preview)?$/i.test(id)) return 90;
  if (/^gemini-3/i.test(id)) return 85;
  if (/^gemini-2\.5-flash$/i.test(id)) return 60;
  if (/^gemini-2\.5-flash-lite/i.test(id)) return 55;
  return 20;
}

export function inferModelTier(
  provider: CloudProviderId,
  id: string,
  rawPricingPrompt?: string | number
): 'free' | 'paid' {
  if (provider === 'gemini') {
    if (/(?:^|[-_.])(pro|ultra)(?:$|[-_.])/i.test(id)) return 'paid';
    return 'free';
  }
  if (provider === 'groq') return 'free';
  if (provider === 'openrouter') {
    if (/:free$/i.test(id)) return 'free';
    if (rawPricingPrompt !== undefined && rawPricingPrompt !== '' && Number(rawPricingPrompt) === 0) {
      return 'free';
    }
    return 'paid';
  }
  return 'paid';
}

function inferModelBadge(provider: CloudProviderId, id: string): string {
  if (/^gemini-([4-9]|\d{2,})/i.test(id) || /gpt-5|claude-.*5/i.test(id)) return 'New';
  if (/reasoner|^o\d|thinking/i.test(id)) return 'Reasoning';
  if (/pro|opus|large/i.test(id)) return 'Pro';
  if (/lite|mini|haiku|small|instant/i.test(id)) return 'Light';
  if (/flash/i.test(id)) return 'Fast';
  if (/vision/i.test(id)) return 'Vision';
  return provider === 'gemini' ? 'Gemini' : provider.toUpperCase();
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

    const methods = Array.isArray(item.supportedGenerationMethods) ? item.supportedGenerationMethods : null;
    if (methods && !methods.some((m) => m === 'generateContent' || m === 'interactions')) {
      continue;
    }

    if (
      /(embedding|imagen|veo|tts|audio|aqa|bisection|robotics|computer-use|customtools|gemini-1\.|gemini-2\.0|gemini-2\.5-pro|gemini-exp)/i.test(
        id
      )
    ) {
      continue;
    }

    const prefersInteractions =
      /^gemini-([4-9]|\d{2,})\b/i.test(id) ||
      Boolean(methods && methods.includes('interactions') && !methods.includes('generateContent'));

    seen.add(id);
    discovered.push({
      id,
      label: (item.displayName || '').trim() || id,
      tier: inferModelTier('gemini', id),
      ...(prefersInteractions ? { apiMode: 'interactions' as const } : {}),
      priority: scoreGeminiModelPriority(id),
    });
  }

  return discovered
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))
    .slice(0, 10)
    .map(({ id, label, tier, apiMode }) => ({
      id,
      label,
      tier,
      ...(apiMode ? { apiMode } : {}),
    }));
}

function scoreGenericVersion(id: string, created?: number): number {
  const verMatch = id.match(/(?:gpt-|claude-(?:sonnet|opus|haiku)-?|grok-|mistral-|llama-?|o)(\d+)(?:[._-](\d+))?/i);
  const major = verMatch ? Number(verMatch[1]) : 0;
  const minor = verMatch?.[2] ? Number(verMatch[2]) : 0;
  const recencyBonus = typeof created === 'number' && created > 0 ? Math.min(99, Math.floor(created / 1e8)) : 0;
  return major * 1000 + minor * 50 + recencyBonus;
}

export function extractProviderAvailableModels(
  provider: CloudProviderId,
  payload: unknown
): DiscoveredModelOption[] {
  if (provider === 'gemini') {
    return extractGeminiAvailableModels(payload);
  }

  const rawData = (
    payload as {
      data?: Array<{
        id?: string;
        display_name?: string;
        name?: string;
        created?: number;
        pricing?: { prompt?: string | number };
      }>;
    } | null
  )?.data;
  if (!Array.isArray(rawData)) return [];

  const seen = new Set<string>();
  const scored: Array<DiscoveredModelOption & { score: number }> = [];

  for (const item of rawData) {
    const id = (item?.id || '').trim();
    if (!id || seen.has(id)) continue;

    // Exclude non-text/chat models across providers
    if (/(whisper|tts|audio|realtime|transcribe|embedding|dall-e|moderation|babbage|davinci|instruct|flux|stable-diffusion|imagen|sora)/i.test(id)) {
      continue;
    }

    if (provider === 'openai' && !/^(gpt-|o\d|chatgpt-)/i.test(id)) {
      continue;
    }
    if (provider === 'anthropic' && !/^claude-/i.test(id)) {
      continue;
    }

    seen.add(id);
    const label = (item?.display_name || item?.name || '').trim() || id;
    scored.push({
      id,
      label,
      badge: inferModelBadge(provider, id),
      tier: inferModelTier(provider, id, item?.pricing?.prompt),
      score: scoreGenericVersion(id, item?.created),
    });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, 12)
    .map(({ id, label, badge, tier }) => ({ id, label, badge, tier }));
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
  record: StoredProviderRecord,
  options?: { skipCloudPush?: boolean }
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
    modelsRefreshedAt: record.modelsRefreshedAt,
    availableModels: record.availableModels,
    quota: record.quota,
  };
  memoryStore.set(provider, cleanRecord);
  const current = readStorageMap();
  current[provider] = cleanRecord;
  writeStorageMap(current);
  notifyKeysUpdated();
  if (!options?.skipCloudPush) {
    void upsertProviderKeyToCloud(provider, cleanRecord);
  }
}

function updateStoredProviderQuota(provider: CloudProviderId, quota: ProviderUsageQuota): void {
  const existing = getStoredProviderRecord(provider);
  if (!existing) return;
  setStoredProviderRecord(
    provider,
    {
      ...existing,
      quota,
    },
    { skipCloudPush: true }
  );
}

export function disconnectProviderKey(provider: CloudProviderId): void {
  memoryStore.delete(provider);
  const current = readStorageMap();
  delete current[provider];
  writeStorageMap(current);
  notifyKeysUpdated();
  void deleteProviderKeyFromCloud(provider);
}

export function clearAllStoredProviderKeys(): void {
  memoryStore.clear();
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(STORAGE_KEY);
  }
  notifyKeysUpdated();
}

const VALID_PROVIDER_IDS = new Set<CloudProviderId>([
  'gemini',
  'openai',
  'anthropic',
  'grok',
  'deepseek',
  'groq',
  'openrouter',
  'mistral',
]);

async function upsertProviderKeyToCloud(
  provider: CloudProviderId,
  record: StoredProviderRecord
): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    const user = await getCurrentPermanentUser();
    if (!supabase || !user) return;
    await supabase.from('user_ai_provider_keys').upsert(
      {
        user_id: user.id,
        provider,
        api_key: record.apiKey,
        verified: Boolean(record.verified),
        verified_at: record.verifiedAt || null,
        models_refreshed_at: record.modelsRefreshedAt || null,
        available_models: Array.isArray(record.availableModels) ? record.availableModels : [],
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,provider' }
    );
  } catch {
    // Non-blocking best-effort cloud sync
  }
}

async function deleteProviderKeyFromCloud(provider: CloudProviderId): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    const user = await getCurrentPermanentUser();
    if (!supabase || !user) return;
    await supabase
      .from('user_ai_provider_keys')
      .delete()
      .eq('user_id', user.id)
      .eq('provider', provider);
  } catch {
    // Non-blocking best-effort cloud sync
  }
}

/**
 * Bi-directional per-user BYOK cloud sync via Supabase (`user_ai_provider_keys` with strict RLS).
 * - Pulls keys saved from other devices (e.g. PC -> HP) into local storage & notifies UI.
 * - Pushes any local verified keys not yet in cloud (e.g. existing PC keys) so mobile gets them automatically.
 */
export async function syncProviderKeysWithCloud(): Promise<{
  pulled: number;
  pushed: number;
}> {
  return globalIdempotencyGuard.dedupeInFlight('byok:syncCloud', async () => {
    try {
      const supabase = getSupabaseClient();
      const user = await getCurrentPermanentUser();
      if (!supabase || !user) return { pulled: 0, pushed: 0 };

      const { data, error } = await supabase
        .from('user_ai_provider_keys')
        .select('provider, api_key, verified, verified_at, models_refreshed_at, available_models, updated_at')
        .eq('user_id', user.id);

      if (error || !Array.isArray(data)) {
        return { pulled: 0, pushed: 0 };
      }

      const localMap = readStorageMap();
      const cloudByProvider = new Map<CloudProviderId, Record<string, unknown>>();
      for (const row of data) {
        const pid = String(row.provider || '') as CloudProviderId;
        if (VALID_PROVIDER_IDS.has(pid) && typeof row.api_key === 'string' && row.api_key.trim()) {
          cloudByProvider.set(pid, row as Record<string, unknown>);
        }
      }

      let pulled = 0;

      // 1. Pull cloud keys that are missing locally or have newer/richer models
      for (const [pid, row] of cloudByProvider.entries()) {
        const localRec = localMap[pid];
        const cloudKey = String(row.api_key || '').trim();
        const cloudModels = Array.isArray(row.available_models)
          ? (row.available_models as DiscoveredModelOption[])
          : undefined;
        const cloudVerified = row.verified !== false;
        const cloudVerifiedAt = typeof row.verified_at === 'string' ? row.verified_at : undefined;
        const cloudRefreshedAt =
          typeof row.models_refreshed_at === 'string' ? row.models_refreshed_at : undefined;

        const localHasDifferentOrMissing =
          !localRec?.apiKey ||
          localRec.apiKey.trim() !== cloudKey ||
          (!localRec.verified && cloudVerified) ||
          ((cloudModels?.length || 0) > (localRec.availableModels?.length || 0));

        if (localHasDifferentOrMissing) {
          const nextRecord: StoredProviderRecord = {
            apiKey: cloudKey,
            verified: cloudVerified,
            verifiedAt: cloudVerifiedAt || localRec?.verifiedAt || new Date().toISOString(),
            modelsRefreshedAt: cloudRefreshedAt || localRec?.modelsRefreshedAt,
            availableModels:
              cloudModels && cloudModels.length > 0 ? cloudModels : localRec?.availableModels,
            quota: localRec?.quota,
          };
          memoryStore.set(pid, nextRecord);
          localMap[pid] = nextRecord;
          pulled++;
        }
      }

      if (pulled > 0) {
        writeStorageMap(localMap);
        notifyKeysUpdated();
      }

      // 2. Batch push any local verified keys not yet present in cloud (eliminates N+1 upserts)
      const nowIso = new Date().toISOString();
      const rowsToPush: Array<{
        user_id: string;
        provider: CloudProviderId;
        api_key: string;
        verified: boolean;
        verified_at: string | null;
        models_refreshed_at: string | null;
        available_models: DiscoveredModelOption[];
        updated_at: string;
      }> = [];

      for (const pid of VALID_PROVIDER_IDS) {
        const localRec = localMap[pid];
        if (localRec?.apiKey?.trim() && localRec.verified && !cloudByProvider.has(pid)) {
          rowsToPush.push({
            user_id: user.id,
            provider: pid,
            api_key: localRec.apiKey,
            verified: Boolean(localRec.verified),
            verified_at: localRec.verifiedAt || null,
            models_refreshed_at: localRec.modelsRefreshedAt || null,
            available_models: Array.isArray(localRec.availableModels) ? localRec.availableModels : [],
            updated_at: nowIso,
          });
        }
      }

      let pushed = 0;
      if (rowsToPush.length > 0) {
        const { error: batchErr } = await supabase
          .from('user_ai_provider_keys')
          .upsert(rowsToPush, { onConflict: 'user_id,provider' });
        if (!batchErr) {
          pushed = rowsToPush.length;
        }
      }

      return { pulled, pushed };
    } catch {
      return { pulled: 0, pushed: 0 };
    }
  });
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
        availableModels = extractProviderAvailableModels('anthropic', body);
        quota = extractQuotaTelemetry(res.headers, body, existingQuota, {
          note: availableModels.length > 0 ? `${availableModels.length} model Claude siap dipakai` : 'Claude API aktif',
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
        try {
          const modelsRes = await fetch('https://openrouter.ai/api/v1/models', {
            headers: { Authorization: `Bearer ${key}` },
          });
          if (modelsRes.ok) {
            const modelsBody = await modelsRes.json().catch(() => null);
            availableModels = extractProviderAvailableModels('openrouter', modelsBody);
          }
        } catch {
          // Non-fatal: OpenRouter /key succeeded
        }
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
        availableModels = extractProviderAvailableModels(provider, body);
        quota = extractQuotaTelemetry(res.headers, body, existingQuota, {
          note: availableModels.length > 0 ? `${availableModels.length} model aktif terdeteksi` : undefined,
        });
      } else {
        errText = (body as { error?: { message?: string } } | null)?.error?.message || `HTTP ${res.status}`;
      }
    }

    if (ok) {
      const nowIso = new Date().toISOString();
      setStoredProviderRecord(provider, {
        apiKey: key,
        verified: true,
        verifiedAt: nowIso,
        modelsRefreshedAt: availableModels && availableModels.length > 0 ? nowIso : undefined,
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

function isTransientGeminiCapacityError(status: number, message: string): boolean {
  if (status === 503 || status === 500 || status === 429) return true;
  return /high demand|overloaded|temporarily unavailable|try again later|resource exhausted/i.test(message);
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

  const rateCheck = aiRequestRateLimiter.check(`direct:${provider}`);
  if (!rateCheck.allowed) {
    throw new AIProviderError({
      code: 'QUOTA_EXCEEDED',
      provider,
      message: `Batas laju request AI tercapai. Tunggu ${Math.max(1, Math.ceil(rateCheck.retryAfterMs / 1000))} detik sebelum mengirim lagi.`,
      retryable: true,
    });
  }

  const prevQuota = getStoredProviderRecord(provider)?.quota;

  try {
    if (provider === 'gemini') {
      const targetModel = normalizeGeminiModelId(model);
      const hasImage = Boolean(imageDataUrl && imageDataUrl.startsWith('data:image/'));
      const imageMimeType = hasImage
        ? imageDataUrl!.split(',')[0].replace(/^data:(.*);base64$/, '$1') || 'image/png'
        : 'image/png';
      const imageBase64 = hasImage ? imageDataUrl!.split(',')[1] || '' : '';

      const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> =
        turns && turns.length > 0
          ? turns.map((t, idx) => {
              const isLastUser = idx === turns.length - 1 && t.role === 'user';
              return {
                role: t.role === 'assistant' ? 'model' : 'user',
                parts: [
                  { text: t.content },
                  ...(isLastUser && hasImage
                    ? [
                        {
                          inline_data: {
                            mime_type: imageMimeType,
                            data: imageBase64,
                          },
                        },
                      ]
                    : []),
                ],
              };
            })
          : [
              {
                role: 'user',
                parts: [
                  { text: prompt || '' },
                  ...(hasImage
                    ? [
                        {
                          inline_data: {
                            mime_type: imageMimeType,
                            data: imageBase64,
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
        const response = await fetch(endpoint, {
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
        const body = await response.json().catch(() => ({}));
        return { res: response, data: body };
      };

      // Note: For multimodal Vision (hasImage), prefer standard generateContent endpoint first because
      // it reliably accepts inline_data base64 images across all Gemini 2.x & 3.x models.
      if (isGeminiInteractionsModel(targetModel) && !hasImage) {
        let interactionInput: unknown;
        if (turns && turns.length > 0) {
          interactionInput =
            turns.length === 1
              ? turns[0].content
              : turns.map((t) =>
                  t.role === 'assistant'
                    ? { type: 'model_output', content: [{ type: 'text', text: t.content }] }
                    : { type: 'text', text: t.content }
                );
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

        const sendInteractionRequest = async (inputPayload: unknown) => {
          const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': key,
            },
            body: JSON.stringify({
              model: targetModel,
              system_instruction: systemPrompt || undefined,
              input: inputPayload,
            }),
          });
          const body = await response.json().catch(() => ({}));
          return { res: response, data: body };
        };

        let { res, data } = await sendInteractionRequest(interactionInput);

        // Fallback once to plain transcript string if a specific steps-based revision rejects structured step_list
        if (
          res.status === 400 &&
          turns &&
          turns.length > 1 &&
          /step_list|turn_list/i.test(String(data?.error?.message || ''))
        ) {
          const transcript = turns
            .map((t) => `${t.role === 'assistant' ? 'Assistant' : 'User'}: ${t.content}`)
            .join('\n\n');
          ({ res, data } = await sendInteractionRequest(transcript));
        }

        if (res.status === 401 || res.status === 403) {
          throw new AIProviderError({
            code: 'API_KEY_MISSING',
            provider,
            message: 'API key Gemini tidak valid atau akses ditolak.',
            retryable: false,
          });
        }

        // Auto-fallback to stable free-tier Flash models when preview/high-demand spikes hit
        if (!res.ok && isTransientGeminiCapacityError(res.status, String(data?.error?.message || ''))) {
          for (const fbModel of ['gemini-3-flash-preview', 'gemini-2.5-flash']) {
            const fb = await requestGeminiGenerateContent(fbModel);
            if (fb.res.ok) {
              updateStoredProviderQuota(provider, extractQuotaTelemetry(fb.res.headers, fb.data, prevQuota));
              return String(fb.data?.candidates?.[0]?.content?.parts?.[0]?.text || '');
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

      if (res.status === 401 || res.status === 403) {
        throw new AIProviderError({
          code: 'API_KEY_MISSING',
          provider,
          message: 'API key Gemini tidak valid atau akses ditolak.',
          retryable: false,
        });
      }

      if (
        !res.ok &&
        targetModel !== 'gemini-2.5-flash' &&
        isTransientGeminiCapacityError(res.status, String(data?.error?.message || ''))
      ) {
        const fb = await requestGeminiGenerateContent('gemini-2.5-flash');
        if (fb.res.ok) {
          res = fb.res;
          data = fb.data;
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
      const hasImage = Boolean(imageDataUrl && imageDataUrl.startsWith('data:image/'));
      const imageMimeType = hasImage
        ? imageDataUrl!.split(',')[0].replace(/^data:(.*);base64$/, '$1') || 'image/png'
        : 'image/png';
      const imageBase64 = hasImage ? imageDataUrl!.split(',')[1] || '' : '';

      const buildAnthropicContent = (text: string, attachImg: boolean) =>
        attachImg
          ? [
              {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: imageMimeType,
                  data: imageBase64,
                },
              },
              { type: 'text', text },
            ]
          : text;

      const anthropicMessages =
        turns && turns.length > 0
          ? turns.map((t, idx) => ({
              role: t.role,
              content: buildAnthropicContent(t.content, hasImage && idx === turns.length - 1 && t.role === 'user'),
            }))
          : [{ role: 'user', content: buildAnthropicContent(prompt || '', hasImage) }];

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
          max_tokens: 8192,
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
    const hasOpenAiImage = Boolean(imageDataUrl && imageDataUrl.startsWith('data:image/'));
    const historyMessages =
      turns && turns.length > 0
        ? turns.map((t, idx) => ({
            role: t.role,
            content:
              hasOpenAiImage && idx === turns.length - 1 && t.role === 'user'
                ? [
                    { type: 'text', text: t.content },
                    { type: 'image_url', image_url: { url: imageDataUrl, detail: 'high' } },
                  ]
                : t.content,
          }))
        : [
            {
              role: 'user' as const,
              content: hasOpenAiImage
                ? [
                    { type: 'text', text: prompt || '' },
                    { type: 'image_url', image_url: { url: imageDataUrl, detail: 'high' } },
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

export const MODELS_REFRESH_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

/**
 * Merge live-discovered models from provider `/models` with static fallback IDs
 * so newly launched models appear automatically while keeping curated labels.
 */
export function getSelectableModelsForProvider(
  provider: CloudProviderId,
  fallbackModelIds: string[],
  labelLookup?: Record<string, { label: string; badge?: string }>
): DiscoveredModelOption[] {
  const discovered = getStoredProviderRecord(provider)?.availableModels || [];
  const merged: DiscoveredModelOption[] = [];
  const seen = new Set<string>();

  for (const item of discovered) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    const known = labelLookup?.[item.id];
    merged.push({
      id: item.id,
      label: known?.label || item.label || item.id,
      badge: known?.badge || item.badge || inferModelBadge(provider, item.id),
      tier: item.tier || inferModelTier(provider, item.id),
      apiMode: item.apiMode,
    });
  }

  for (const modelId of fallbackModelIds) {
    if (!modelId || seen.has(modelId)) continue;
    // When live models are discovered, still ensure gemini-4-hydrogen is present for Gemini;
    // otherwise only append fallbacks if discovery hasn't populated yet.
    if (discovered.length > 0 && !(provider === 'gemini' && modelId === 'gemini-4-hydrogen')) {
      continue;
    }
    seen.add(modelId);
    const known = labelLookup?.[modelId];
    merged.push({
      id: modelId,
      label: known?.label || modelId,
      badge: known?.badge || inferModelBadge(provider, modelId),
      tier: inferModelTier(provider, modelId),
    });
  }

  // Always list Free-tier models before Paid models while keeping relative priority order
  const freeModels = merged.filter((m) => m.tier !== 'paid');
  const paidModels = merged.filter((m) => m.tier === 'paid');
  return [...freeModels, ...paidModels];
}

async function fetchModelsForConnectedProvider(
  provider: CloudProviderId,
  apiKey: string
): Promise<DiscoveredModelOption[] | null> {
  try {
    if (provider === 'gemini') {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
        headers: { 'x-goog-api-key': apiKey },
      });
      if (!res.ok) return null;
      const body = await res.json().catch(() => null);
      return extractProviderAvailableModels('gemini', body);
    }
    if (provider === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/models', {
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
      });
      if (!res.ok) return null;
      const body = await res.json().catch(() => null);
      return extractProviderAvailableModels('anthropic', body);
    }
    const base = getOpenAICompatibleBaseUrl(provider);
    const res = await fetch(`${base}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) return null;
    const body = await res.json().catch(() => null);
    return extractProviderAvailableModels(provider, body);
  } catch {
    return null;
  }
}

/**
 * Automatically refresh `/models` lists for connected BYOK providers (12h TTL unless `force: true`).
 * Non-destructive: failures leave existing stored keys and model lists intact.
 */
export async function refreshConnectedProviderModels(options?: {
  force?: boolean;
  provider?: CloudProviderId;
}): Promise<{ refreshedProviders: CloudProviderId[]; totalModels: number }> {
  const force = Boolean(options?.force);
  const targets = options?.provider
    ? CLOUD_PROVIDER_CATALOG.filter((p) => p.id === options.provider)
    : CLOUD_PROVIDER_CATALOG;

  const refreshedProviders: CloudProviderId[] = [];
  let totalModels = 0;

  await Promise.all(
    targets.map(async (meta) => {
      const rec = getStoredProviderRecord(meta.id);
      if (!rec?.apiKey || !rec.verified) return;

      const lastMs = rec.modelsRefreshedAt ? Date.parse(rec.modelsRefreshedAt) : 0;
      const isFresh =
        Number.isFinite(lastMs) &&
        lastMs > 0 &&
        Date.now() - lastMs < MODELS_REFRESH_TTL_MS &&
        Array.isArray(rec.availableModels) &&
        rec.availableModels.length > 0;

      if (!force && isFresh) {
        totalModels += rec.availableModels?.length || 0;
        return;
      }

      const discovered = await fetchModelsForConnectedProvider(meta.id, rec.apiKey);
      if (discovered && discovered.length > 0) {
        setStoredProviderRecord(meta.id, {
          ...rec,
          availableModels: discovered,
          modelsRefreshedAt: new Date().toISOString(),
        });
        refreshedProviders.push(meta.id);
        totalModels += discovered.length;
      } else {
        totalModels += rec.availableModels?.length || 0;
      }
    })
  );

  return { refreshedProviders, totalModels };
}
