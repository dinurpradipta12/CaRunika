import { isAdminAuthenticated, loadAdminSession } from '@/services/admin/adminService';
import { localPrefs } from '@/services/storage/localPrefs';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBrandsStore } from '@/stores/useBrandsStore';
import {
  DEFAULT_ACTION_WEIGHTS,
  DEFAULT_QUOTA_LIMITS,
  FREE_CAROUSEL_LIMIT,
  FREE_INTERNAL_CREDIT_LIMIT,
  PREMIUM_INTERNAL_CREDIT_LIMIT,
  QUOTA_WINDOW_MS,
  type AdminAiSettingsView,
  type AdminManagedAiStats,
  type AdminUserPlanRow,
  type AgentRoleKey,
  type ManagedAiAction,
  type ManagedAiProvider,
  type ManagedAiQuotaError,
  type ManagedAiQuotaLimits,
  type UserPlanRole,
  type UserPlanTier,
  type UserUsageStatus,
} from '@/types/managedAi';

const LOCAL_QUOTA_KEY_PREFIX = 'cozel_managed_ai_quota_v1';
const LOCAL_ADMIN_CFG_KEY = 'cozel_managed_ai_admin_cfg_v1';
const USAGE_EVENT_NAME = 'cozel:managed-ai-usage-updated';

interface LocalQuotaState {
  plan: UserPlanTier;
  role: UserPlanRole;
  windowStartedAt: number | null;
  creditsUsed: number;
  carouselsUsed: number;
}

interface LocalAdminConfigState {
  provider: ManagedAiProvider;
  baseUrl: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  defaultModel: string;
  visionModel: string;
  agentModels: Record<AgentRoleKey, string>;
  actionWeights: Record<ManagedAiAction, number>;
  quotaLimits?: ManagedAiQuotaLimits;
  updatedAt: string;
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function extractQuotaLimitsFromWeights(
  raw: Record<string, unknown> | null | undefined
): ManagedAiQuotaLimits {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_QUOTA_LIMITS };
  return {
    freeCreditLimit: clampInt(raw._free_credit_limit, FREE_INTERNAL_CREDIT_LIMIT, 10, 50_000),
    freeCarouselLimit: clampInt(raw._free_carousel_limit, FREE_CAROUSEL_LIMIT, 1, 50),
    premiumCreditLimit: clampInt(raw._premium_credit_limit, PREMIUM_INTERNAL_CREDIT_LIMIT, 100, 100_000),
    windowHours: clampInt(raw._window_hours, 5, 1, 24),
  };
}

function stripQuotaLimitMeta(
  raw: Record<string, unknown> | null | undefined
): Record<ManagedAiAction, number> {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    carousel_generate: clampInt(src.carousel_generate, DEFAULT_ACTION_WEIGHTS.carousel_generate, 0, 10_000),
    carousel_refine_slide: clampInt(src.carousel_refine_slide, DEFAULT_ACTION_WEIGHTS.carousel_refine_slide, 0, 10_000),
    reference_analyze: clampInt(src.reference_analyze, DEFAULT_ACTION_WEIGHTS.reference_analyze, 0, 10_000),
    autopilot_run: clampInt(src.autopilot_run, DEFAULT_ACTION_WEIGHTS.autopilot_run, 0, 10_000),
    quick_script: clampInt(src.quick_script, DEFAULT_ACTION_WEIGHTS.quick_script, 0, 10_000),
  };
}

export class ManagedAiQuotaExceededError extends Error implements ManagedAiQuotaError {
  code = 'QUOTA_EXCEEDED' as const;
  reason: string;
  usage: UserUsageStatus;

  constructor(reason: string, usage: UserUsageStatus) {
    super(reason);
    this.name = 'ManagedAiQuotaExceededError';
    this.reason = reason;
    this.usage = usage;
  }
}

export function getActiveScopeIds(): { ownerId: string; workspaceId: string } {
  const user = useAuthStore.getState().user;
  const ownerId = user?.uid ? `sb_${user.uid}` : localPrefs.getWorkspaceUserId() || 'local_guest';
  const baseWorkspaceId = localPrefs.getWorkspaceUserId() || ownerId;
  const activeBrandId = useBrandsStore.getState().activeBrandId;
  const workspaceId = activeBrandId
    ? `${baseWorkspaceId}::brand:${activeBrandId}`
    : baseWorkspaceId;
  return { ownerId, workspaceId };
}

/**
 * Resilient JSON parser that handles markdown fences, prose wrappers, and trailing commas.
 */
export function parseResilientJson<T = unknown>(rawText: string): T | null {
  const cleaned = (rawText || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .replace(/^```(?:json|javascript|ts)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const tryParse = (candidate: string): T | null => {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      try {
        const repaired = candidate.replace(/,\s*([}\]])/g, '$1');
        return JSON.parse(repaired) as T;
      } catch {
        return null;
      }
    }
  };

  const direct = tryParse(cleaned);
  if (direct !== null) return direct;

  // Locate first balanced JSON object or array
  const objStart = cleaned.indexOf('{');
  const arrStart = cleaned.indexOf('[');
  const startCandidates = [objStart, arrStart].filter((i) => i >= 0).sort((a, b) => a - b);

  for (const start of startCandidates) {
    const openChar = cleaned[start];
    const closeChar = openChar === '{' ? '}' : ']';
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;
      if (ch === openChar) depth++;
      else if (ch === closeChar) {
        depth--;
        if (depth === 0) {
          const parsed = tryParse(cleaned.slice(start, i + 1));
          if (parsed !== null) return parsed;
          break;
        }
      }
    }
  }

  return null;
}

function getLocalQuotaKey(scopeOwnerId?: string): string {
  const ownerId = scopeOwnerId || getActiveScopeIds().ownerId;
  return `${LOCAL_QUOTA_KEY_PREFIX}:${ownerId}`;
}

function readLocalQuotaState(ownerId?: string): LocalQuotaState {
  const fallbackRole: UserPlanRole = isAdminAuthenticated() ? 'admin' : 'user';
  const fallback: LocalQuotaState = {
    plan: fallbackRole === 'admin' ? 'premium' : 'free',
    role: fallbackRole,
    windowStartedAt: null,
    creditsUsed: 0,
    carouselsUsed: 0,
  };
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(getLocalQuotaKey(ownerId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LocalQuotaState>;
    return {
      plan: parsed.plan === 'premium' ? 'premium' : 'free',
      role: parsed.role === 'admin' ? 'admin' : fallbackRole,
      windowStartedAt: typeof parsed.windowStartedAt === 'number' ? parsed.windowStartedAt : null,
      creditsUsed: Number(parsed.creditsUsed) >= 0 ? Number(parsed.creditsUsed) : 0,
      carouselsUsed: Number(parsed.carouselsUsed) >= 0 ? Number(parsed.carouselsUsed) : 0,
    };
  } catch {
    return fallback;
  }
}

function writeLocalQuotaState(state: LocalQuotaState, ownerId?: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(getLocalQuotaKey(ownerId), JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function toUsageStatus(state: LocalQuotaState, nowMs = Date.now()): UserUsageStatus {
  const limits = readLocalAdminConfig().quotaLimits ?? DEFAULT_QUOTA_LIMITS;
  const windowMs = Math.max(1, limits.windowHours) * 60 * 60 * 1000;
  const expired = !state.windowStartedAt || state.windowStartedAt + windowMs <= nowMs;
  const creditsUsed = expired ? 0 : state.creditsUsed;
  const carouselsUsed = expired ? 0 : state.carouselsUsed;
  const resetAtMs = expired ? nowMs + windowMs : (state.windowStartedAt ?? nowMs) + windowMs;
  const limit = state.plan === 'premium' ? limits.premiumCreditLimit : limits.freeCreditLimit;
  const usagePct = Math.min(100, Math.max(0, Math.round((creditsUsed / Math.max(1, limit)) * 100)));

  return {
    plan: state.plan,
    role: state.role,
    usagePct,
    carouselsUsed,
    carouselsLimit: state.plan === 'premium' ? null : limits.freeCarouselLimit,
    resetAt: new Date(resetAtMs).toISOString(),
  };
}

export function consumeLocalQuota(options: {
  action: ManagedAiAction;
  isCarouselGenerate?: boolean;
  ownerId?: string;
  nowMs?: number;
  weights?: Record<ManagedAiAction, number>;
}): { allowed: true; usage: UserUsageStatus } | { allowed: false; reason: string; usage: UserUsageStatus } {
  const nowMs = options.nowMs ?? Date.now();
  const state = readLocalQuotaState(options.ownerId);
  const cfg = readLocalAdminConfig();
  const limits = cfg.quotaLimits ?? DEFAULT_QUOTA_LIMITS;
  const windowMs = Math.max(1, limits.windowHours) * 60 * 60 * 1000;

  if (!state.windowStartedAt || state.windowStartedAt + windowMs <= nowMs) {
    state.windowStartedAt = nowMs;
    state.creditsUsed = 0;
    state.carouselsUsed = 0;
  }

  const weights = options.weights ?? cfg.actionWeights ?? DEFAULT_ACTION_WEIGHTS;
  const cost = Math.max(0, Number(weights[options.action] ?? DEFAULT_ACTION_WEIGHTS[options.action] ?? 10));
  const creditLimit = state.plan === 'premium' ? limits.premiumCreditLimit : limits.freeCreditLimit;
  const carouselLimit = state.plan === 'premium' ? null : limits.freeCarouselLimit;

  if (carouselLimit !== null && options.isCarouselGenerate && state.carouselsUsed >= carouselLimit) {
    const usage = toUsageStatus(state, nowMs);
    return {
      allowed: false,
      reason: `Batas ${carouselLimit} carousel per ${limits.windowHours} jam untuk paket Free sudah tercapai.`,
      usage: { ...usage, usagePct: Math.max(usage.usagePct, 100) },
    };
  }

  if (state.creditsUsed + cost > creditLimit) {
    const usage = toUsageStatus(state, nowMs);
    return {
      allowed: false,
      reason:
        state.plan === 'premium'
          ? `Kuota pemakaian ${limits.windowHours} jam sedang penuh. Silakan tunggu hingga reset berikutnya.`
          : `Kuota pemakaian ${limits.windowHours} jam paket Free sudah penuh. Upgrade ke Premium atau tunggu reset.`,
      usage,
    };
  }

  state.creditsUsed += cost;
  if (options.isCarouselGenerate) {
    state.carouselsUsed += 1;
  }
  writeLocalQuotaState(state, options.ownerId);
  const usage = toUsageStatus(state, nowMs);
  emitUsageUpdate(usage);
  return { allowed: true, usage };
}

export function setLocalPlanForTesting(plan: UserPlanTier, role: UserPlanRole = 'user', ownerId?: string): void {
  const cur = readLocalQuotaState(ownerId);
  writeLocalQuotaState({ ...cur, plan, role }, ownerId);
  emitUsageUpdate(toUsageStatus({ ...cur, plan, role }));
}

export function resetLocalQuotaForTesting(ownerId?: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  window.localStorage.removeItem(getLocalQuotaKey(ownerId));
}

function readLocalAdminConfig(): LocalAdminConfigState {
  const fallback: LocalAdminConfigState = {
    provider: 'openai',
    baseUrl: '',
    hasApiKey: false,
    apiKeyMasked: '',
    defaultModel: 'gpt-4o-mini',
    visionModel: 'gpt-4o-mini',
    agentModels: {
      orchestrator: '',
      researcher: '',
      strategist: '',
      scriptwriter: '',
      designer: '',
    },
    actionWeights: { ...DEFAULT_ACTION_WEIGHTS },
    quotaLimits: { ...DEFAULT_QUOTA_LIMITS },
    updatedAt: new Date().toISOString(),
  };
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(LOCAL_ADMIN_CFG_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LocalAdminConfigState>;
    return {
      ...fallback,
      ...parsed,
      agentModels: { ...fallback.agentModels, ...(parsed.agentModels || {}) },
      actionWeights: { ...fallback.actionWeights, ...(parsed.actionWeights || {}) },
      quotaLimits: { ...DEFAULT_QUOTA_LIMITS, ...(parsed.quotaLimits || {}) },
    };
  } catch {
    return fallback;
  }
}

export function emitUsageUpdate(usage: UserUsageStatus): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(USAGE_EVENT_NAME, { detail: usage }));
}

export function subscribeUsageUpdates(handler: (usage: UserUsageStatus) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (ev: Event) => {
    const detail = (ev as CustomEvent<UserUsageStatus>).detail;
    if (detail) handler(detail);
  };
  window.addEventListener(USAGE_EVENT_NAME, listener);
  return () => window.removeEventListener(USAGE_EVENT_NAME, listener);
}

export function formatResetCountdown(resetAtIso: string, nowMs = Date.now()): string {
  const target = new Date(resetAtIso).getTime();
  if (!Number.isFinite(target)) return '5j 0m';
  const diffMs = Math.max(0, target - nowMs);
  const totalMin = Math.ceil(diffMs / 60_000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours <= 0) return `${mins}m`;
  return `${hours}j ${mins}m`;
}

function mapUsagePayload(raw: Record<string, unknown> | null | undefined, fallbackRole: UserPlanRole = 'user'): UserUsageStatus {
  const plan: UserPlanTier = raw?.plan === 'premium' ? 'premium' : 'free';
  const role: UserPlanRole = raw?.role === 'admin' ? 'admin' : fallbackRole;
  return {
    plan,
    role,
    usagePct: Math.min(100, Math.max(0, Number(raw?.usage_pct ?? raw?.usagePct ?? 0))),
    carouselsUsed: Math.max(0, Number(raw?.carousels_used ?? raw?.carouselsUsed ?? 0)),
    carouselsLimit:
      raw?.carousels_limit === null || plan === 'premium'
        ? null
        : Number(raw?.carousels_limit ?? FREE_CAROUSEL_LIMIT),
    resetAt:
      typeof raw?.reset_at === 'string'
        ? raw.reset_at
        : new Date(Date.now() + QUOTA_WINDOW_MS).toISOString(),
  };
}

export async function fetchMyUsageStatus(): Promise<UserUsageStatus> {
  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      if (client) {
        const { data: sessionData } = await client.auth.getSession();
        if (sessionData.session?.access_token) {
          const { data, error } = await client.rpc('get_my_ai_usage_status');
          if (!error && data && typeof data === 'object') {
            const status = mapUsagePayload(data as Record<string, unknown>);
            emitUsageUpdate(status);
            return status;
          }
        }
      }
    } catch {
      // Fallback to local state when migration 033 is not yet applied locally
    }
  }
  return toUsageStatus(readLocalQuotaState());
}

export interface ManagedAiProxyRequest {
  action: ManagedAiAction;
  isCarouselGenerate?: boolean;
  agentRole?: AgentRoleKey;
  systemPrompt: string;
  prompt: string;
  imageDataUrls?: string[];
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface ManagedAiProxyResponse {
  ok: true;
  text: string;
  usage: UserUsageStatus;
  usedLocalFallback: boolean;
  proxyError?: string;
}

/**
 * Calls server-side Edge Function `ai-carousel-proxy` with user JWT (or verified Admin token).
 * - Admin API key is NEVER sent to or received by the browser.
 * - Provider/model names are NEVER surfaced in user-facing responses.
 * - Surfaces `proxyError` when falling back locally so callers never silently fake AI success.
 */
export async function callManagedAiProxy(
  req: ManagedAiProxyRequest
): Promise<ManagedAiProxyResponse> {
  let proxyError: string | undefined;

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const adminToken = loadAdminSession()?.token || '';
      const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || '';
      const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || '';

      if (supabaseUrl && anonKey) {
        const sessionRes = client ? await client.auth.getSession() : null;
        const jwt = sessionRes?.data.session?.access_token || '';
        if (jwt || adminToken) {
          const resp = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/functions/v1/ai-carousel-proxy`, {
            method: 'POST',
            signal: req.signal,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${jwt || anonKey}`,
              apikey: anonKey,
            },
            body: JSON.stringify({
              action: req.action,
              adminToken,
              isCarouselGenerate: Boolean(req.isCarouselGenerate),
              agentRole: req.agentRole,
              systemPrompt: req.systemPrompt,
              prompt: req.prompt,
              imageDataUrls: req.imageDataUrls || [],
              maxTokens: req.maxTokens ?? 4096,
            }),
          });

          if (resp.status === 429) {
            const errBody = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
            const usage = mapUsagePayload(errBody);
            emitUsageUpdate(usage);
            throw new ManagedAiQuotaExceededError(
              String(errBody.reason || 'Batas pemakaian 5 jam sudah tercapai.'),
              usage
            );
          }

          if (resp.ok) {
            const json = (await resp.json()) as {
              ok: boolean;
              text: string;
              usage?: Record<string, unknown>;
            };
            const usage = mapUsagePayload(json.usage);
            emitUsageUpdate(usage);
            return {
              ok: true,
              text: String(json.text || ''),
              usage,
              usedLocalFallback: false,
            };
          }

          const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
          proxyError =
            errJson.error ||
            (resp.status === 404
              ? 'Edge Function ai-carousel-proxy belum di-deploy di Supabase.'
              : `Server proxy mengembalikan HTTP ${resp.status}.`);
        } else {
          proxyError = 'Sesi login belum aktif.';
        }
      }
    } catch (err) {
      if (err instanceof ManagedAiQuotaExceededError) throw err;
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      proxyError =
        err instanceof Error
          ? `Edge Function ai-carousel-proxy belum dapat dijangkau (${err.message}).`
          : 'Edge Function ai-carousel-proxy belum dapat dijangkau.';
    }
  } else {
    proxyError = 'Supabase belum dikonfigurasi.';
  }

  const localGate = consumeLocalQuota({
    action: req.action,
    isCarouselGenerate: req.isCarouselGenerate,
  });
  if (!localGate.allowed) {
    throw new ManagedAiQuotaExceededError(localGate.reason, localGate.usage);
  }

  return {
    ok: true,
    text: '',
    usage: localGate.usage,
    usedLocalFallback: true,
    proxyError,
  };
}

export async function fetchAdminManagedAiSettings(): Promise<{
  settings: AdminAiSettingsView;
  users: AdminUserPlanRow[];
  stats: AdminManagedAiStats;
  fromCloud: boolean;
  cloudError?: string;
}> {
  let cloudError: string | undefined;
  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const adminToken = loadAdminSession()?.token || null;
      if (client) {
        const { data, error } = await client.rpc('admin_get_ai_settings', {
          p_admin_token: adminToken,
        });
        if (error) {
          cloudError = error.message;
        }
        if (!error && data && typeof data === 'object') {
          const rec = data as Record<string, unknown>;
          const s = (rec.settings || {}) as Record<string, unknown>;
          const rawUsers = Array.isArray(rec.users) ? rec.users : [];
          const st = (rec.stats || {}) as Record<string, unknown>;
          return {
            fromCloud: true,
            settings: {
              provider: (String(s.provider || 'openai') as ManagedAiProvider),
              baseUrl: String(s.base_url || ''),
              hasApiKey: Boolean(s.has_api_key),
              apiKeyMasked: String(s.api_key_masked || ''),
              encryptedAtRest: Boolean(s.encrypted_at_rest),
              defaultModel: String(s.default_model || 'gpt-4o-mini'),
              visionModel: String(s.vision_model || 'gpt-4o-mini'),
              agentModels: {
                orchestrator: String((s.agent_models as Record<string, unknown>)?.orchestrator || ''),
                researcher: String((s.agent_models as Record<string, unknown>)?.researcher || ''),
                strategist: String((s.agent_models as Record<string, unknown>)?.strategist || ''),
                scriptwriter: String((s.agent_models as Record<string, unknown>)?.scriptwriter || ''),
                designer: String((s.agent_models as Record<string, unknown>)?.designer || ''),
              },
              actionWeights: stripQuotaLimitMeta(s.action_weights as Record<string, unknown>),
              quotaLimits: extractQuotaLimitsFromWeights(s.action_weights as Record<string, unknown>),
              updatedAt: typeof s.updated_at === 'string' ? s.updated_at : undefined,
            },
            users: rawUsers.map((u) => {
              const row = u as Record<string, unknown>;
              return {
                userId: String(row.user_id || ''),
                userEmail: String(row.user_email || '—'),
                role: row.role === 'admin' ? 'admin' : 'user',
                plan: row.plan === 'premium' ? 'premium' : 'free',
                usagePct: Number(row.usage_pct || 0),
                carouselsUsed: Number(row.carousels_used || 0),
                carouselsLimit: row.carousels_limit === null ? null : Number(row.carousels_limit ?? 2),
                resetAt: String(row.reset_at || new Date(Date.now() + QUOTA_WINDOW_MS).toISOString()),
                updatedAt: String(row.updated_at || new Date().toISOString()),
              };
            }),
            stats: {
              totalUsers: Number(st.total_users || 0),
              premiumUsers: Number(st.premium_users || 0),
              freeUsers: Number(st.free_users || 0),
              requestsLast5h: Number(st.requests_last_5h || 0),
              carouselsLast24h: Number(st.carousels_last_24h || 0),
            },
          };
        }
      }
    } catch (err) {
      cloudError = err instanceof Error ? err.message : 'Gagal menghubungi server Supabase.';
    }
  }

  const localCfg = readLocalAdminConfig();
  const localQuota = readLocalQuotaState();
  const localUsage = toUsageStatus(localQuota);
  const authUser = useAuthStore.getState().user;

  return {
    fromCloud: false,
    cloudError,
    settings: { ...localCfg },
    users: [
      {
        userId: authUser?.uid || 'local-user',
        userEmail: authUser?.email || 'local@workspace',
        role: localUsage.role,
        plan: localUsage.plan,
        usagePct: localUsage.usagePct,
        carouselsUsed: localUsage.carouselsUsed,
        carouselsLimit: localUsage.carouselsLimit,
        resetAt: localUsage.resetAt,
        updatedAt: new Date().toISOString(),
      },
    ],
    stats: {
      totalUsers: 1,
      premiumUsers: localUsage.plan === 'premium' ? 1 : 0,
      freeUsers: localUsage.plan === 'free' ? 1 : 0,
      requestsLast5h: localQuota.creditsUsed > 0 ? 1 : 0,
      carouselsLast24h: localQuota.carouselsUsed,
    },
  };
}

export async function saveAdminManagedAiSettings(input: {
  provider: ManagedAiProvider;
  baseUrl: string;
  apiKey?: string;
  defaultModel: string;
  visionModel: string;
  agentModels: Record<AgentRoleKey, string>;
  actionWeights: Record<ManagedAiAction, number>;
  quotaLimits?: ManagedAiQuotaLimits;
}): Promise<{ ok: boolean; cloudSynced: boolean; message: string }> {
  const normalizedLimits: ManagedAiQuotaLimits = {
    freeCreditLimit: clampInt(input.quotaLimits?.freeCreditLimit, FREE_INTERNAL_CREDIT_LIMIT, 10, 50_000),
    freeCarouselLimit: clampInt(input.quotaLimits?.freeCarouselLimit, FREE_CAROUSEL_LIMIT, 1, 50),
    premiumCreditLimit: clampInt(input.quotaLimits?.premiumCreditLimit, PREMIUM_INTERNAL_CREDIT_LIMIT, 100, 100_000),
    windowHours: clampInt(input.quotaLimits?.windowHours, 5, 1, 24),
  };

  // Cache non-secret weights & quota caps locally so client fallback matches Admin settings
  if (typeof window !== 'undefined' && window.localStorage) {
    const prevLocal = readLocalAdminConfig();
    window.localStorage.setItem(
      LOCAL_ADMIN_CFG_KEY,
      JSON.stringify({
        ...prevLocal,
        actionWeights: input.actionWeights,
        quotaLimits: normalizedLimits,
        updatedAt: new Date().toISOString(),
      })
    );
  }

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const adminToken = loadAdminSession()?.token || null;
      if (client) {
        const weightsPayload = {
          ...input.actionWeights,
          _free_credit_limit: normalizedLimits.freeCreditLimit,
          _free_carousel_limit: normalizedLimits.freeCarouselLimit,
          _premium_credit_limit: normalizedLimits.premiumCreditLimit,
          _window_hours: normalizedLimits.windowHours,
        };
        const { error } = await client.rpc('admin_save_ai_settings', {
          p_admin_token: adminToken,
          p_provider: input.provider,
          p_base_url: input.baseUrl.trim(),
          p_api_key: input.apiKey?.trim() || '',
          p_default_model: input.defaultModel.trim(),
          p_vision_model: input.visionModel.trim(),
          p_agent_models: input.agentModels,
          p_action_weights: weightsPayload,
        });
        if (!error) {
          return {
            ok: true,
            cloudSynced: true,
            message: 'Tersimpan di Supabase DB dengan enkripsi PGP-at-rest (API Key tidak pernah bocor ke browser).',
          };
        }
        return {
          ok: false,
          cloudSynced: false,
          message: `Gagal menyimpan ke Supabase DB: ${error.message}. Pastikan migration 033 sudah dijalankan di SQL Editor.`,
        };
      }
    } catch (err) {
      return {
        ok: false,
        cloudSynced: false,
        message: err instanceof Error ? `Gagal menghubungi DB: ${err.message}` : 'Gagal menyimpan ke DB.',
      };
    }
  }

  const prev = readLocalAdminConfig();
  const masked =
    input.apiKey && input.apiKey.trim().length >= 8
      ? `${input.apiKey.trim().slice(0, 4)}••••••••${input.apiKey.trim().slice(-4)}`
      : input.apiKey && input.apiKey.trim().length > 0
        ? '••••••••'
        : prev.apiKeyMasked;

  const next: LocalAdminConfigState = {
    provider: input.provider,
    baseUrl: input.baseUrl.trim(),
    hasApiKey: prev.hasApiKey || Boolean(input.apiKey?.trim()),
    apiKeyMasked: masked,
    defaultModel: input.defaultModel.trim() || prev.defaultModel,
    visionModel: input.visionModel.trim() || prev.visionModel,
    agentModels: input.agentModels,
    actionWeights: input.actionWeights,
    quotaLimits: normalizedLimits,
    updatedAt: new Date().toISOString(),
  };

  // Never persist raw API key in browser localStorage!
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(LOCAL_ADMIN_CFG_KEY, JSON.stringify(next));
  }

  return {
    ok: true,
    cloudSynced: false,
    message: 'Konfigurasi tersimpan lokal (jalankan migration 033 di Supabase untuk penyimpanan DB terenkripsi).',
  };
}

function getDefaultBaseUrl(provider: ManagedAiProvider): string {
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

export interface TestConnectionResult {
  connected: boolean;
  latencyMs?: number;
  viaServer: boolean;
  message: string;
  models?: string[];
  recommendedDefaultModel?: string;
  recommendedVisionModel?: string;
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

/**
 * Tests the Admin Managed AI connection.
 * Prefers server-side Edge Function `ai-carousel-proxy` (`action: 'admin_test_connection'`).
 * Falls back to a lightweight direct ping ONLY if the Edge Function isn't deployed locally yet
 * AND the admin typed an API key in the password input. Never persists or echoes the key.
 */
export async function testAdminManagedAiConnection(input: {
  provider: ManagedAiProvider;
  baseUrl: string;
  apiKey?: string;
  defaultModel: string;
}): Promise<TestConnectionResult> {
  const adminToken = loadAdminSession()?.token || '';

  // 1. Server-side test via Edge Function proxy (recommended production path)
  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || '';
      const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || '';
      const sessionRes = client ? await client.auth.getSession() : null;
      const jwt = sessionRes?.data.session?.access_token || anonKey;

      if (supabaseUrl && anonKey) {
        const resp = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/functions/v1/ai-carousel-proxy`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${jwt}`,
            apikey: anonKey,
          },
          body: JSON.stringify({
            action: 'admin_test_connection',
            adminToken,
            provider: input.provider,
            baseUrl: input.baseUrl.trim(),
            apiKey: input.apiKey?.trim() || '',
            defaultModel: input.defaultModel.trim(),
          }),
        });

        const data = (await resp.json().catch(() => null)) as {
          ok?: boolean;
          connected?: boolean;
          latencyMs?: number;
          message?: string;
          error?: string;
          models?: string[];
          recommendedDefaultModel?: string;
          recommendedVisionModel?: string;
        } | null;

        if (data && typeof data.connected === 'boolean') {
          return {
            connected: data.connected,
            latencyMs: data.latencyMs,
            viaServer: true,
            models: Array.isArray(data.models) ? data.models : undefined,
            recommendedDefaultModel: data.recommendedDefaultModel,
            recommendedVisionModel: data.recommendedVisionModel,
            message: data.connected
              ? data.message || `Terhubung via server proxy (${data.latencyMs || 0}ms).`
              : data.error || 'Gagal terhubung ke provider AI.',
          };
        }
      }
    } catch {
      // Edge Function unreachable / not yet deployed -> try local ping below
    }
  }

  // 2. Local fallback ping (only when admin typed key directly in form)
  const key = input.apiKey?.trim() || '';
  if (!key) {
    return {
      connected: false,
      viaServer: false,
      message:
        'Edge Function ai-carousel-proxy belum terdeploy. Isi API Key di kolom untuk test lokal, atau jalankan migration 033 & deploy Edge Function untuk test via server.',
    };
  }

  const base = (input.baseUrl.trim() || getDefaultBaseUrl(input.provider)).replace(/\/+$/, '');
  const model = input.defaultModel.trim() || 'gpt-4o-mini';
  const t0 = Date.now();

  try {
    // Auto-discover available models from /models first
    let modelsResp: Response;
    if (input.provider === 'gemini') {
      modelsResp = await fetch(`${base}/models?key=${encodeURIComponent(key)}`);
    } else if (input.provider === 'anthropic') {
      modelsResp = await fetch(`${base}/models`, {
        headers: {
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
      });
    } else {
      modelsResp = await fetch(`${base}/models`, {
        headers: { Authorization: `Bearer ${key}` },
      });
    }

    if (modelsResp.status === 401 || modelsResp.status === 403) {
      const latencyMs = Math.max(1, Date.now() - t0);
      return {
        connected: false,
        latencyMs,
        viaServer: false,
        message: `HTTP ${modelsResp.status}: API Key ditolak oleh ${input.provider}. Periksa ulang key & Base URL.`,
      };
    }

    if (modelsResp.ok) {
      const latencyMs = Math.max(1, Date.now() - t0);
      const data = (await modelsResp.json().catch(() => ({}))) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
        data?: Array<{ id?: string }>;
      };
      let models: string[] = [];
      if (input.provider === 'gemini' && Array.isArray(data?.models)) {
        models = data.models
          .filter(
            (m) =>
              !Array.isArray(m.supportedGenerationMethods) ||
              m.supportedGenerationMethods.includes('generateContent')
          )
          .map((m) => String(m.name || '').replace(/^models\//, ''))
          .filter(Boolean);
      } else if (Array.isArray(data?.data)) {
        models = data.data.map((m) => String(m.id || '').trim()).filter(Boolean);
      }
      models = Array.from(new Set(models)).sort((a, b) => a.localeCompare(b));
      if (models.length > 0) {
        const rec = pickRecommendedModels(models);
        return {
          connected: true,
          latencyMs,
          viaServer: false,
          models,
          recommendedDefaultModel: rec.defaultModel,
          recommendedVisionModel: rec.visionModel,
          message: `Terhubung lokal ke ${input.provider} · ${models.length} model terdeteksi (${latencyMs}ms).`,
        };
      }
    }

    // Fallback lightweight ping when /models returns 404/405
    if (input.provider === 'gemini') {
      const resp = await fetch(
        `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
            generationConfig: { maxOutputTokens: 8 },
          }),
        }
      );
      const latencyMs = Math.max(1, Date.now() - t0);
      if (!resp.ok) {
        return { connected: false, latencyMs, viaServer: false, message: `Gagal terhubung (HTTP ${resp.status}). Periksa API Key & model.` };
      }
      return {
        connected: true,
        latencyMs,
        viaServer: false,
        message: `Terhubung lokal ke ${input.provider} (${latencyMs}ms). Deploy Edge Function untuk produksi server-side.`,
      };
    }

    if (input.provider === 'anthropic') {
      const resp = await fetch(`${base}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 8,
          messages: [{ role: 'user', content: 'Reply with OK' }],
        }),
      });
      const latencyMs = Math.max(1, Date.now() - t0);
      if (!resp.ok) {
        return { connected: false, latencyMs, viaServer: false, message: `Gagal terhubung (HTTP ${resp.status}). Periksa API Key & model.` };
      }
      return {
        connected: true,
        latencyMs,
        viaServer: false,
        message: `Terhubung lokal ke ${input.provider} (${latencyMs}ms). Deploy Edge Function untuk produksi server-side.`,
      };
    }

    const resp = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Reply with OK' }],
        max_tokens: 8,
      }),
    });
    const latencyMs = Math.max(1, Date.now() - t0);
    if (!resp.ok) {
      return {
        connected: false,
        latencyMs,
        viaServer: false,
        message: `Gagal terhubung (HTTP ${resp.status}). Periksa Base URL, API Key & nama model.`,
      };
    }
    return {
      connected: true,
      latencyMs,
      viaServer: false,
      message: `Terhubung lokal ke ${input.provider} (${latencyMs}ms). Deploy Edge Function untuk produksi server-side.`,
    };
  } catch (err) {
    return {
      connected: false,
      viaServer: false,
      message:
        err instanceof Error
          ? `Tidak bisa menjangkau endpoint (${err.message}). Jika terkena CORS browser, deploy Edge Function ai-carousel-proxy.`
          : 'Gagal terhubung ke endpoint AI.',
    };
  }
}

export async function updateAdminUserPlan(
  userId: string,
  plan: UserPlanTier,
  role?: UserPlanRole
): Promise<{ ok: boolean; message: string }> {
  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const adminToken = loadAdminSession()?.token || null;
      if (client) {
        const { error } = await client.rpc('admin_set_user_plan', {
          p_admin_token: adminToken,
          p_user_id: userId,
          p_plan: plan,
          p_role: role ?? null,
        });
        if (!error) {
          return { ok: true, message: `Paket user diubah menjadi ${plan.toUpperCase()}.` };
        }
      }
    } catch {
      // fall back to local toggle
    }
  }

  setLocalPlanForTesting(plan, role ?? 'user');
  return { ok: true, message: `Mode lokal diubah ke paket ${plan.toUpperCase()}.` };
}
