import { create } from 'zustand';
import { fetchMyUsageStatus } from '@/services/ai/managedAiProxyClient';
import {
  consumeServerUserQuota,
  DEFAULT_MONETIZATION_CONFIG,
  fetchMyMonetizationState,
  formatCooldownRemaining,
  FREE_TIER_LIMITS,
  getTodayQuotaDateKey,
  PRO_FEATURE_DESCRIPTIONS,
  type ConsumeQuotaResult,
  type MonetizationConfig,
  type PaymentSubmissionRecord,
  type ProFeatureKey,
  type UsageCounterState,
  type UserSubscriptionInfo,
} from '@/services/monetization/monetizationService';
import { useToastStore } from '@/stores/useToastStore';

interface MonetizationState {
  hydrated: boolean;
  loading: boolean;
  config: MonetizationConfig;
  subscription: UserSubscriptionInfo;
  isProActive: boolean;
  isServerAdmin: boolean;
  counters: Record<string, UsageCounterState>;
  latestSubmission: PaymentSubmissionRecord | null;
  upgradeModalOpen: boolean;
  upgradeFeatureReason: ProFeatureKey | null;

  hydrateMonetization: () => Promise<void>;
  openUpgradeModal: (feature?: ProFeatureKey) => void;
  closeUpgradeModal: () => void;

  /** True when Paid Mode is ON and current user does NOT have active Pro access */
  isFreeRestricted: () => boolean;

  /** Check & open Upgrade Modal if a boolean Pro feature is locked */
  guardProFeature: (feature: ProFeatureKey) => boolean;

  /** Atomically consume server-side quota; opens Upgrade Modal & returns false when exceeded */
  consumeAssistantMessageQuota: () => Promise<ConsumeQuotaResult>;
  consumeTextPlatformGenerateQuota: () => Promise<ConsumeQuotaResult>;
  consumeIdeationCreateQuota: () => Promise<ConsumeQuotaResult>;
  consumeIdeationDrilldownQuota: (planId: string) => Promise<ConsumeQuotaResult>;
  consumeDailyDeckQuota: () => Promise<ConsumeQuotaResult>;
}

const DEFAULT_SUB: UserSubscriptionInfo = {
  tierId: 'free',
  tierName: 'Free',
  status: 'active',
  startsAt: new Date(0).toISOString(),
  expiresAt: null,
  updatedAt: new Date(0).toISOString(),
};

export const useMonetizationStore = create<MonetizationState>((set, get) => ({
  hydrated: false,
  loading: false,
  config: DEFAULT_MONETIZATION_CONFIG,
  subscription: DEFAULT_SUB,
  isProActive: false, // Fail-closed: never unlock Pro until server verifies
  isServerAdmin: false,
  counters: {},
  latestSubmission: null,
  upgradeModalOpen: false,
  upgradeFeatureReason: null,

  hydrateMonetization: async () => {
    set({ loading: true });
    try {
      const [monRes, usageRes] = await Promise.allSettled([
        fetchMyMonetizationState(),
        fetchMyUsageStatus(),
      ]);
      const state = monRes.status === 'fulfilled' ? monRes.value : null;
      const usage = usageRes.status === 'fulfilled' ? usageRes.value : null;
      if (state) {
        set({
          hydrated: true,
          loading: false,
          config: state.config,
          subscription: state.subscription,
          isProActive: state.isProActive,
          isServerAdmin: usage?.role === 'admin',
          counters: state.counters,
          latestSubmission: state.latestSubmission,
        });
      } else {
        set({
          hydrated: true,
          loading: false,
          isServerAdmin: usage?.role === 'admin',
        });
      }
    } catch {
      set({ hydrated: true, loading: false });
    }
  },

  openUpgradeModal: (feature) =>
    set({
      upgradeModalOpen: true,
      upgradeFeatureReason: feature ?? null,
    }),

  closeUpgradeModal: () =>
    set({
      upgradeModalOpen: false,
      upgradeFeatureReason: null,
    }),

  isFreeRestricted: () => {
    const { config, isProActive, isServerAdmin } = get();
    if (isServerAdmin) return false;
    return Boolean(config.isEnabled && !isProActive);
  },

  guardProFeature: (feature) => {
    if (!get().isFreeRestricted()) return true;
    const meta = PRO_FEATURE_DESCRIPTIONS[feature];
    useToastStore.getState().pushToast({
      title: meta.title,
      description: meta.summary,
      variant: 'warning',
    });
    set({ upgradeModalOpen: true, upgradeFeatureReason: feature });
    return false;
  },

  consumeAssistantMessageQuota: async () => {
    if (!get().isFreeRestricted()) {
      return {
        allowed: true,
        isPro: true,
        usedCount: 0,
        limit: FREE_TIER_LIMITS.assistantMessagesPerWindow,
      };
    }
    const res = await consumeServerUserQuota(
      'assistant_msg',
      FREE_TIER_LIMITS.assistantMessagesPerWindow,
      FREE_TIER_LIMITS.assistantCooldownHours
    );
    void get().hydrateMonetization();
    if (!res.allowed) {
      const waitText = formatCooldownRemaining(res.cooldownUntil);
      useToastStore.getState().pushToast({
        title: 'Batas 100 pesan Cozel Assistant tercapai',
        description: waitText
          ? `Tunggu ${waitText} lagi atau Upgrade ke Pro untuk akses tanpa batas.`
          : 'Upgrade ke Pro untuk menggunakan Cozel Assistant tanpa batas.',
        variant: 'warning',
      });
      set({ upgradeModalOpen: true, upgradeFeatureReason: 'assistant_quota' });
    }
    return res;
  },

  consumeTextPlatformGenerateQuota: async () => {
    if (!get().isFreeRestricted()) {
      return {
        allowed: true,
        isPro: true,
        usedCount: 0,
        limit: FREE_TIER_LIMITS.maxTextPlatformGenerates,
      };
    }
    const res = await consumeServerUserQuota(
      'text_generate',
      FREE_TIER_LIMITS.maxTextPlatformGenerates,
      0
    );
    void get().hydrateMonetization();
    if (!res.allowed) {
      get().guardProFeature('text_generate_quota');
    }
    return res;
  },

  consumeIdeationCreateQuota: async () => {
    if (!get().isFreeRestricted()) {
      return { allowed: true, isPro: true, usedCount: 0, limit: FREE_TIER_LIMITS.maxIdeations };
    }
    const res = await consumeServerUserQuota('ideation_create', FREE_TIER_LIMITS.maxIdeations, 0);
    void get().hydrateMonetization();
    if (!res.allowed) {
      get().guardProFeature('ideation_quota');
    }
    return res;
  },

  consumeIdeationDrilldownQuota: async (planId: string) => {
    if (!get().isFreeRestricted()) {
      return {
        allowed: true,
        isPro: true,
        usedCount: 0,
        limit: FREE_TIER_LIMITS.maxIdeationDrilldownsPerBoard,
      };
    }
    const res = await consumeServerUserQuota(
      `ideation_drilldown:${planId}`,
      FREE_TIER_LIMITS.maxIdeationDrilldownsPerBoard,
      0
    );
    void get().hydrateMonetization();
    if (!res.allowed) {
      get().guardProFeature('ideation_drilldown_quota');
    }
    return res;
  },

  consumeDailyDeckQuota: async () => {
    if (!get().isFreeRestricted()) {
      return {
        allowed: true,
        isPro: true,
        usedCount: 0,
        limit: FREE_TIER_LIMITS.maxDecksPerDay,
      };
    }
    const dateKey = getTodayQuotaDateKey();
    const res = await consumeServerUserQuota(
      `deck_daily:${dateKey}`,
      FREE_TIER_LIMITS.maxDecksPerDay,
      24
    );
    void get().hydrateMonetization();
    if (!res.allowed) {
      get().guardProFeature('deck_daily_quota');
    }
    return res;
  },
}));
