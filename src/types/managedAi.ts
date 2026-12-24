export type ManagedAiProvider =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'sumopod'
  | 'groq'
  | 'openai-compatible';

export type ManagedAiAction =
  | 'carousel_generate'
  | 'carousel_refine_slide'
  | 'reference_analyze'
  | 'autopilot_run'
  | 'quick_script';

export type AgentRoleKey =
  | 'orchestrator'
  | 'researcher'
  | 'strategist'
  | 'scriptwriter'
  | 'designer';

export type UserPlanTier = 'free' | 'premium';
export type UserPlanRole = 'user' | 'admin';

export interface UserUsageStatus {
  plan: UserPlanTier;
  role: UserPlanRole;
  /** Percentage 0–100 (raw credit numbers are never exposed to users) */
  usagePct: number;
  carouselsUsed: number;
  /** null means unlimited carousels inside the 5-hour window */
  carouselsLimit: number | null;
  resetAt: string;
}

export interface ManagedAiQuotaLimits {
  freeCreditLimit: number;
  freeCarouselLimit: number;
  premiumCreditLimit: number;
  windowHours: number;
}

export interface AdminAiSettingsView {
  provider: ManagedAiProvider;
  baseUrl: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  encryptedAtRest?: boolean;
  defaultModel: string;
  visionModel: string;
  agentModels: Record<AgentRoleKey, string>;
  actionWeights: Record<ManagedAiAction, number>;
  quotaLimits?: ManagedAiQuotaLimits;
  updatedAt?: string;
}

export interface AdminUserPlanRow {
  userId: string;
  userEmail: string;
  role: UserPlanRole;
  plan: UserPlanTier;
  usagePct: number;
  carouselsUsed: number;
  carouselsLimit: number | null;
  resetAt: string;
  updatedAt: string;
}

export interface AdminManagedAiStats {
  totalUsers: number;
  premiumUsers: number;
  freeUsers: number;
  requestsLast5h: number;
  carouselsLast24h: number;
}

export interface ManagedAiQuotaError {
  code: 'QUOTA_EXCEEDED';
  reason: string;
  usage: UserUsageStatus;
}

export const DEFAULT_ACTION_WEIGHTS: Record<ManagedAiAction, number> = {
  carousel_generate: 50,
  carousel_refine_slide: 15,
  reference_analyze: 10,
  autopilot_run: 60,
  quick_script: 10,
};

export const FREE_INTERNAL_CREDIT_LIMIT = 100;
export const FREE_CAROUSEL_LIMIT = 2;
export const PREMIUM_INTERNAL_CREDIT_LIMIT = 10_000;
export const QUOTA_WINDOW_MS = 5 * 60 * 60 * 1000;

export const DEFAULT_QUOTA_LIMITS: ManagedAiQuotaLimits = {
  freeCreditLimit: FREE_INTERNAL_CREDIT_LIMIT,
  freeCarouselLimit: FREE_CAROUSEL_LIMIT,
  premiumCreditLimit: PREMIUM_INTERNAL_CREDIT_LIMIT,
  windowHours: 5,
};
