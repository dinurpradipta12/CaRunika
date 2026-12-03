import {
  IdempotencyGuard,
  globalIdempotencyGuard,
  mutationRpcRateLimiter,
  quotaMutationQueue,
} from '@/lib/infra';
import { loadAdminSession } from '@/services/admin/adminService';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';

export const FREE_TIER_LIMITS = {
  assistantMessagesPerWindow: 100,
  assistantCooldownHours: 5,
  maxApiKeys: 1,
  maxTextPlatformGenerates: 10,
  maxIdeations: 2,
  maxIdeationDrilldownsPerBoard: 5,
  maxCarouselThemes: 3,
  maxDecksPerDay: 5,
  maxBrandWorkspaces: 2,
} as const;

export type ProFeatureKey =
  | 'assistant_quota'
  | 'multi_api_key'
  | 'text_generate_quota'
  | 'text_live_view'
  | 'ideation_quota'
  | 'ideation_drilldown_quota'
  | 'ideation_multi_platform'
  | 'ideation_csv_export'
  | 'ideation_phasing_timeline'
  | 'carousel_themes'
  | 'carousel_canva_ppt_export'
  | 'deck_daily_quota'
  | 'client_review_preview'
  | 'multi_brand_switcher'
  | 'editor_assistant'
  | 'pipeline_content_plan'
  | 'pipeline_inbox_review'
  | 'reels_pdf_export'
  | 'reels_teleprompter'
  | 'analytics_page'
  | 'bio_optimizer'
  | 'custom_themes';

export const PRO_FEATURE_DESCRIPTIONS: Record<ProFeatureKey, { title: string; summary: string }> = {
  assistant_quota: {
    title: 'Batas Pesan Cozel Assistant Tercapai',
    summary: `Paket Free dibatasi ${FREE_TIER_LIMITS.assistantMessagesPerWindow} pesan dengan cooldown ${FREE_TIER_LIMITS.assistantCooldownHours} jam. Upgrade ke Pro untuk chat tanpa batas.`,
  },
  multi_api_key: {
    title: 'Multi API Provider Terkunci',
    summary: `Paket Free hanya mendukung maksimal ${FREE_TIER_LIMITS.maxApiKeys} API Key terhubung. Upgrade ke Pro untuk menambah banyak provider AI sekaligus.`,
  },
  text_generate_quota: {
    title: 'Kuota Generate Threads & LinkedIn Habis',
    summary: `Paket Free dibatasi maksimal ${FREE_TIER_LIMITS.maxTextPlatformGenerates}x generate ke Threads & LinkedIn. Upgrade ke Pro untuk generate tanpa batas.`,
  },
  text_live_view: {
    title: 'Live View Threads & LinkedIn (Pro)',
    summary: 'Preview tampilan langsung Threads & LinkedIn hanya tersedia di paket Pro.',
  },
  ideation_quota: {
    title: 'Batas Content Ideation Tercapai',
    summary: `Paket Free dibatasi maksimal ${FREE_TIER_LIMITS.maxIdeations}x pembuatan Content Ideation. Upgrade ke Pro untuk ideation tanpa batas.`,
  },
  ideation_drilldown_quota: {
    title: 'Batas Tambah Cabang Ideation Tercapai',
    summary: `Paket Free dibatasi maksimal ${FREE_TIER_LIMITS.maxIdeationDrilldownsPerBoard}x tambah cabang per ideation. Upgrade ke Pro untuk eksplorasi cabang tanpa batas.`,
  },
  ideation_multi_platform: {
    title: 'Pilihan Multi-Platform di Ideation (Pro)',
    summary: 'Memilih platform selain Instagram langsung dari papan Content Ideation khusus untuk paket Pro.',
  },
  ideation_csv_export: {
    title: 'Download CSV Bank Ide (Pro)',
    summary: 'Export CSV dari papan Content Ideation hanya tersedia untuk pengguna Pro.',
  },
  ideation_phasing_timeline: {
    title: 'Content Phasing & Timeline (Pro)',
    summary: 'Penjadwalan otomatis Week 1-5, Calendar View, dan Timeline View hanya tersedia di paket Pro.',
  },
  carousel_themes: {
    title: 'Tema Visual Carousel Premium (Pro)',
    summary: `Paket Free membuka maksimal ${FREE_TIER_LIMITS.maxCarouselThemes} tema visual Carousel. Upgrade ke Pro untuk membuka seluruh koleksi tema.`,
  },
  carousel_canva_ppt_export: {
    title: 'Export ke Canva / PowerPoint PPTX (Pro)',
    summary: 'Export slide editable ke Canva / PPTX khusus untuk paket Pro.',
  },
  deck_daily_quota: {
    title: 'Batas Harian Pembuatan Deck Tercapai',
    summary: `Paket Free dibatasi maksimal ${FREE_TIER_LIMITS.maxDecksPerDay} deck per hari. Upgrade ke Pro untuk membuat deck tanpa batas harian.`,
  },
  client_review_preview: {
    title: 'Link Preview & Review Klien (Pro)',
    summary: 'Membuat tautan review publik untuk klien hanya tersedia di paket Pro.',
  },
  multi_brand_switcher: {
    title: 'Batas Multi Brand Switcher Tercapai',
    summary: `Paket Free mendukung maksimal ${FREE_TIER_LIMITS.maxBrandWorkspaces} Brand Workspace. Upgrade ke Pro untuk mengelola brand tanpa batas.`,
  },
  editor_assistant: {
    title: 'AI Edit Bantu di Canvas Editor (Pro)',
    summary: 'Fitur Cozel AI Edit Bantu pada editor visual hanya tersedia untuk paket Pro.',
  },
  pipeline_content_plan: {
    title: 'Tab Content Plan (Pro)',
    summary: 'Master Content Plan & jadwal Phasing tersimpan hanya tersedia untuk paket Pro.',
  },
  pipeline_inbox_review: {
    title: 'Tab Inbox Review Klien (Pro)',
    summary: 'Inbox persetujuan & catatan revisi klien hanya tersedia untuk paket Pro.',
  },
  reels_pdf_export: {
    title: 'Export PDF Script Reels (Pro)',
    summary: 'Export naskah Reels/TikTok/Shorts ke dokumen PDF produksi khusus untuk paket Pro.',
  },
  reels_teleprompter: {
    title: 'Teleprompter Studio (Pro)',
    summary: 'Mode Teleprompter layar penuh saat rekaman hanya tersedia untuk paket Pro.',
  },
  analytics_page: {
    title: 'Halaman Content Analytics (Pro)',
    summary: 'Dashboard analitik performa & audit konten hanya tersedia untuk paket Pro.',
  },
  bio_optimizer: {
    title: 'Bio Optimizer Whiteboard (Pro)',
    summary: 'Audit screenshot profil IG, TikTok & LinkedIn beserta saran bio efektif dan preview Sebelum/Sesudah khusus untuk paket Pro.',
  },
  custom_themes: {
    title: 'My Themes Privat (Pro)',
    summary: 'Buat & simpan tema visual pribadimu dari JSON, CSV, hasil ekstrak gambar AI, atau langsung dari Editor dengan sinkronisasi cloud privat khusus paket Pro.',
  },
};

export interface MonetizationPackageTier {
  id: string;
  name: string;
  tagline: string;
  priceIdr: number;
  durationDays: number; // 0 = lifetime (for paid tiers) or unlimited free
  badge?: string;
  highlights: string[];
}

export interface MonetizationConfig {
  isEnabled: boolean;
  useUniqueCode: boolean;
  qrisImageDataUrl: string | null;
  qrisMerchantName: string;
  paymentInstructions: string;
  whatsappContact: string;
  packages: MonetizationPackageTier[];
  updatedAt: string;
}

export interface UserSubscriptionInfo {
  tierId: string;
  tierName: string;
  status: 'active' | 'expired' | 'revoked';
  startsAt: string;
  expiresAt: string | null;
  updatedAt: string;
}

export interface UsageCounterState {
  usedCount: number;
  windowStartedAt: string;
  cooldownUntil: string | null;
}

export interface PaymentSubmissionRecord {
  id: string;
  userId?: string;
  userEmail?: string | null;
  userName?: string | null;
  tierId: string;
  tierName: string;
  amountIdr: number;
  uniqueCode: number;
  durationDays: number;
  senderName: string;
  proofImageDataUrl?: string;
  hasProofImage?: boolean;
  proofViewedAt?: string | null;
  notes?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  adminNote?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
}

export interface AdminBotNotificationConfig {
  isEnabled: boolean;
  telegramBotToken: string;
  telegramChatId: string;
  webhookUrl: string;
  notifyNewMember: boolean;
  notifyProSubmission: boolean;
  notifyProApproved: boolean;
  notifyClientReview: boolean;
  updatedAt?: string;
}

export interface AdminUserSubscriptionRow {
  userId: string;
  userEmail: string | null;
  tierId: string;
  tierName: string;
  status: 'active' | 'expired' | 'revoked';
  startsAt: string;
  expiresAt: string | null;
  grantedBy: string;
  notes?: string | null;
  updatedAt: string;
}

export interface MyMonetizationStateResponse {
  config: MonetizationConfig;
  subscription: UserSubscriptionInfo;
  isProActive: boolean;
  counters: Record<string, UsageCounterState>;
  latestSubmission: PaymentSubmissionRecord | null;
}

export interface ConsumeQuotaResult {
  allowed: boolean;
  isPro: boolean;
  reason?: string;
  usedCount: number;
  limit: number;
  remaining?: number;
  cooldownUntil?: string | null;
}

export const DEFAULT_MONETIZATION_PACKAGES: MonetizationPackageTier[] = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'Untuk mencoba alur dasar Cozel',
    priceIdr: 0,
    durationDays: 0,
    badge: 'Gratis',
    highlights: [
      'Cozel Assistant maks. 100 pesan (cooldown 5 jam)',
      'Maksimal 1 API Key terhubung',
      'Generate Threads & LinkedIn maks. 10x',
      'Content Ideation maks. 2x (5x cabang/ideation)',
      'Maksimal 3 tema Carousel & 5 deck/hari',
      'Maksimal 2 Brand Workspace',
    ],
  },
  {
    id: 'pro_monthly',
    name: 'Pro Bulanan',
    tagline: 'Buka seluruh fitur produksi & klien selama 30 hari',
    priceIdr: 99000,
    durationDays: 30,
    badge: 'Paling Populer',
    highlights: [
      'Cozel Assistant tanpa batas harian',
      'Multi API Key & Unlimited Brand Switcher',
      'Unlimited Generate Threads, LinkedIn & Live View',
      'Unlimited Ideation, Multi-Platform, CSV, Phasing & Timeline',
      'Semua tema Carousel + Export Canva / PPT + Edit Bantu',
      'Unlimited Deck, Client Review, Content Plan, Inbox, Reels PDF, Teleprompter & Analytics',
    ],
  },
  {
    id: 'pro_quarterly',
    name: 'Pro 3 Bulan',
    tagline: 'Lebih hemat untuk kreator & agensi aktif (90 hari)',
    priceIdr: 249000,
    durationDays: 90,
    badge: 'Hemat 16%',
    highlights: [
      'Semua benefit Pro Bulanan selama 90 hari penuh',
      'Prioritas verifikasi & dukungan update fitur baru',
      'Cocok untuk tim konten & agensi multi-klien',
    ],
  },
];

export const DEFAULT_MONETIZATION_CONFIG: MonetizationConfig = {
  isEnabled: false,
  useUniqueCode: true,
  qrisImageDataUrl: null,
  qrisMerchantName: 'Cozel Studio',
  paymentInstructions:
    'Scan QRIS di atas sesuai nominal paket, lalu upload bukti transfer agar admin segera mengaktifkan akses Pro kamu.',
  whatsappContact: '',
  packages: DEFAULT_MONETIZATION_PACKAGES,
  updatedAt: new Date(0).toISOString(),
};

function resolveUseUniqueCodeFromRaw(cfg: Record<string, unknown>): boolean {
  if (typeof cfg.useUniqueCode === 'boolean') return cfg.useUniqueCode;
  if (Array.isArray(cfg.packages) && cfg.packages.length > 0) {
    const first = cfg.packages[0] as Record<string, unknown> | undefined;
    if (first && typeof first.useUniqueCode === 'boolean') {
      return first.useUniqueCode;
    }
  }
  return true;
}

export function formatIdr(amount: number): string {
  return `Rp ${Math.max(0, Math.round(amount)).toLocaleString('id-ID')}`;
}

export function formatCooldownRemaining(cooldownUntil?: string | null): string {
  if (!cooldownUntil) return '';
  const diffMs = new Date(cooldownUntil).getTime() - Date.now();
  if (diffMs <= 0) return 'sebentar lagi';
  const totalMins = Math.ceil(diffMs / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours > 0 && mins > 0) return `${hours} jam ${mins} menit`;
  if (hours > 0) return `${hours} jam`;
  return `${mins} menit`;
}

export interface ProSubscriptionBadgeInfo {
  hasProBadge: boolean;
  tierName: string;
  isLifetime: boolean;
  remainingDays: number | null;
  remainingLabel: string;
  expiresDateLabel: string | null;
  canRenewNow: boolean; // true strictly when active timed Pro has < 5 full days left
}

const DAY_MS = 86_400_000;

/**
 * Computes whether a user should display the Pro gold ring badge, remaining subscription
 * duration label, and whether the `< 5 days` renewal button should appear.
 */
export function computeProSubscriptionBadgeInfo(
  subscription: UserSubscriptionInfo,
  isProActive: boolean,
  nowMs = Date.now()
): ProSubscriptionBadgeInfo {
  const isActivePaidPro = Boolean(
    isProActive &&
      subscription &&
      subscription.status === 'active' &&
      subscription.tierId &&
      subscription.tierId !== 'free'
  );

  if (!isActivePaidPro) {
    return {
      hasProBadge: false,
      tierName: 'Free',
      isLifetime: false,
      remainingDays: null,
      remainingLabel: '',
      expiresDateLabel: null,
      canRenewNow: false,
    };
  }

  const tierName = subscription.tierName?.trim() || 'Cozel Pro';

  if (!subscription.expiresAt) {
    return {
      hasProBadge: true,
      tierName,
      isLifetime: true,
      remainingDays: null,
      remainingLabel: 'Aktif Selamanya',
      expiresDateLabel: null,
      canRenewNow: false,
    };
  }

  const expiresMs = new Date(subscription.expiresAt).getTime();
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    return {
      hasProBadge: false,
      tierName: 'Free',
      isLifetime: false,
      remainingDays: null,
      remainingLabel: '',
      expiresDateLabel: null,
      canRenewNow: false,
    };
  }

  const diffMs = expiresMs - nowMs;
  const expiresDateLabel = new Date(expiresMs).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  if (diffMs < DAY_MS) {
    const hours = Math.max(1, Math.ceil(diffMs / 3_600_000));
    return {
      hasProBadge: true,
      tierName,
      isLifetime: false,
      remainingDays: 0,
      remainingLabel: `Sisa ${hours} jam lagi`,
      expiresDateLabel,
      canRenewNow: true,
    };
  }

  if (diffMs < 5 * DAY_MS) {
    const days = Math.max(1, Math.floor(diffMs / DAY_MS));
    return {
      hasProBadge: true,
      tierName,
      isLifetime: false,
      remainingDays: days,
      remainingLabel: `Sisa ${days} hari lagi`,
      expiresDateLabel,
      canRenewNow: true,
    };
  }

  const days = Math.ceil(diffMs / DAY_MS);
  return {
    hasProBadge: true,
    tierName,
    isLifetime: false,
    remainingDays: days,
    remainingLabel: `Sisa ${days} hari`,
    expiresDateLabel,
    canRenewNow: false,
  };
}

export function getTodayQuotaDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function fetchMyMonetizationState(): Promise<MyMonetizationStateResponse | null> {
  if (!isSupabaseConfigured()) return null;
  const client = getSupabaseClient();
  if (!client) return null;

  const { data, error } = await client.rpc('get_my_monetization_state');
  if (error || !data) {
    return null;
  }

  const raw = data as Record<string, unknown>;
  const cfg = (raw.config || {}) as Record<string, unknown>;
  const sub = (raw.subscription || {}) as Record<string, unknown>;

  return {
    config: {
      isEnabled: Boolean(cfg.isEnabled),
      useUniqueCode: resolveUseUniqueCodeFromRaw(cfg),
      qrisImageDataUrl: typeof cfg.qrisImageDataUrl === 'string' ? cfg.qrisImageDataUrl : null,
      qrisMerchantName:
        typeof cfg.qrisMerchantName === 'string' && cfg.qrisMerchantName.trim()
          ? cfg.qrisMerchantName
          : 'Cozel Studio',
      paymentInstructions:
        typeof cfg.paymentInstructions === 'string'
          ? cfg.paymentInstructions
          : DEFAULT_MONETIZATION_CONFIG.paymentInstructions,
      whatsappContact: typeof cfg.whatsappContact === 'string' ? cfg.whatsappContact : '',
      packages:
        Array.isArray(cfg.packages) && cfg.packages.length > 0
          ? (cfg.packages as MonetizationPackageTier[])
          : DEFAULT_MONETIZATION_PACKAGES,
      updatedAt: String(cfg.updatedAt || new Date().toISOString()),
    },
    subscription: {
      tierId: String(sub.tierId || 'free'),
      tierName: String(sub.tierName || 'Free'),
      status: (sub.status as UserSubscriptionInfo['status']) || 'active',
      startsAt: String(sub.startsAt || new Date().toISOString()),
      expiresAt: typeof sub.expiresAt === 'string' ? sub.expiresAt : null,
      updatedAt: String(sub.updatedAt || new Date().toISOString()),
    },
    isProActive: Boolean(raw.isProActive),
    counters: (raw.counters as Record<string, UsageCounterState>) || {},
    latestSubmission: (raw.latestSubmission as PaymentSubmissionRecord) || null,
  };
}

export async function consumeServerUserQuota(
  counterKey: string,
  limit: number,
  cooldownHours = 0
): Promise<ConsumeQuotaResult> {
  if (!isSupabaseConfigured()) {
    return { allowed: true, isPro: true, usedCount: 0, limit };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { allowed: true, isPro: true, usedCount: 0, limit };
  }

  return quotaMutationQueue.enqueue(`quota:${counterKey}`, async () => {
    mutationRpcRateLimiter.assertAllowed(`quota:${counterKey}`, 'Kuota Layanan');

    const { data, error } = await client.rpc('consume_user_quota', {
      p_counter_key: counterKey,
      p_limit: limit,
      p_cooldown_hours: cooldownHours,
    });

    if (error || !data) {
      // Fail-closed only if user is not Pro — fallback safe response
      return {
        allowed: false,
        isPro: false,
        reason: error?.message || 'quota_check_failed',
        usedCount: limit,
        limit,
        remaining: 0,
      };
    }

    const res = data as Record<string, unknown>;
    return {
      allowed: Boolean(res.allowed),
      isPro: Boolean(res.isPro),
      reason: typeof res.reason === 'string' ? res.reason : undefined,
      usedCount: Number(res.usedCount || 0),
      limit: Number(res.limit || limit),
      remaining: typeof res.remaining === 'number' ? res.remaining : undefined,
      cooldownUntil: typeof res.cooldownUntil === 'string' ? res.cooldownUntil : null,
    };
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob | null> {
  try {
    const res = await fetch(dataUrl);
    return await res.blob();
  } catch {
    return null;
  }
}

export async function submitQrisPaymentProof(payload: {
  tierId: string;
  tierName: string;
  amountIdr: number;
  uniqueCode: number;
  durationDays: number;
  senderName: string;
  proofImageDataUrl: string;
  notes?: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Supabase belum terhubung.' };
  }

  const idemKey = IdempotencyGuard.createKey('qris_submit', {
    tierId: payload.tierId,
    amountIdr: payload.amountIdr,
    uniqueCode: payload.uniqueCode,
    senderName: payload.senderName.trim().toLowerCase(),
  });

  return globalIdempotencyGuard.executeOnce(idemKey, 45_000, async () => {
    mutationRpcRateLimiter.assertAllowed('qris:submit', 'Kirim Bukti Pembayaran');

    // Upload compressed proof image to Supabase Storage so Telegram sendPhoto can attach it
    let proofPublicUrl = '';
    let proofStoragePath = '';
    try {
      const { data: userData } = await client.auth.getUser();
      const uid = userData.user?.id;
      const blob = uid ? await dataUrlToBlob(payload.proofImageDataUrl) : null;
      if (uid && blob) {
        const ext = blob.type.includes('png') ? 'png' : 'jpg';
        const path = `${uid}/qris_${Date.now()}.${ext}`;
        const { error: uploadErr } = await client.storage
          .from('payment-proofs')
          .upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: true });
        if (!uploadErr) {
          const { data: pub } = client.storage.from('payment-proofs').getPublicUrl(path);
          if (pub?.publicUrl) {
            proofPublicUrl = pub.publicUrl;
            proofStoragePath = path;
          }
        }
      }
    } catch {
      // Non-fatal: still submit payment with base64 proof & text Telegram notification
    }

    const appOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const { data, error } = await client.rpc('submit_qris_payment_proof', {
      p_tier_id: payload.tierId,
      p_tier_name: payload.tierName,
      p_amount_idr: payload.amountIdr,
      p_unique_code: payload.uniqueCode,
      p_duration_days: payload.durationDays,
      p_sender_name: payload.senderName,
      p_proof_image_data_url: payload.proofImageDataUrl,
      p_notes: payload.notes || '',
      p_proof_public_url: proofPublicUrl,
      p_proof_storage_path: proofStoragePath,
      p_app_origin: appOrigin,
    });

    if (error) {
      return { ok: false, error: error.message };
    }
    const res = (data || {}) as Record<string, unknown>;
    return { ok: Boolean(res.ok), id: typeof res.id === 'string' ? res.id : undefined };
  });
}

// ============================================================================
// ADMIN APIs (Strictly verified via active admin_sessions token in Postgres)
// ============================================================================

function requireAdminToken(): string {
  const session = loadAdminSession();
  if (!session?.token) {
    throw new Error('Sesi Admin tidak ditemukan atau sudah berakhir. Silakan login ulang.');
  }
  return session.token;
}

export interface AdminMonetizationOverview {
  config: MonetizationConfig;
  submissions: PaymentSubmissionRecord[];
  subscriptions: AdminUserSubscriptionRow[];
}

export async function fetchAdminMonetizationOverview(): Promise<AdminMonetizationOverview> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase belum dikonfigurasi.');
  }
  const token = requireAdminToken();
  const { data, error } = await client.rpc('admin_get_monetization_overview', {
    p_token: token,
  });
  if (error) {
    throw new Error(error.message);
  }
  const raw = (data || {}) as Record<string, unknown>;
  const cfg = (raw.config || {}) as Record<string, unknown>;
  return {
    config: {
      isEnabled: Boolean(cfg.isEnabled),
      useUniqueCode: resolveUseUniqueCodeFromRaw(cfg),
      qrisImageDataUrl: typeof cfg.qrisImageDataUrl === 'string' ? cfg.qrisImageDataUrl : null,
      qrisMerchantName:
        typeof cfg.qrisMerchantName === 'string' && cfg.qrisMerchantName.trim()
          ? cfg.qrisMerchantName
          : 'Cozel Studio',
      paymentInstructions:
        typeof cfg.paymentInstructions === 'string'
          ? cfg.paymentInstructions
          : DEFAULT_MONETIZATION_CONFIG.paymentInstructions,
      whatsappContact: typeof cfg.whatsappContact === 'string' ? cfg.whatsappContact : '',
      packages:
        Array.isArray(cfg.packages) && cfg.packages.length > 0
          ? (cfg.packages as MonetizationPackageTier[])
          : DEFAULT_MONETIZATION_PACKAGES,
      updatedAt: String(cfg.updatedAt || new Date().toISOString()),
    },
    submissions: Array.isArray(raw.submissions)
      ? (raw.submissions as PaymentSubmissionRecord[])
      : [],
    subscriptions: Array.isArray(raw.subscriptions)
      ? (raw.subscriptions as AdminUserSubscriptionRow[])
      : [],
  };
}

export async function saveAdminMonetizationConfig(config: MonetizationConfig): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase belum dikonfigurasi.');
  }
  const token = requireAdminToken();
  const packagesWithMeta = config.packages.map((pkg, idx) =>
    idx === 0 ? { ...pkg, useUniqueCode: config.useUniqueCode } : pkg
  );
  const { error } = await client.rpc('admin_save_monetization_config', {
    p_token: token,
    p_is_enabled: config.isEnabled,
    p_qris_image_data_url: config.qrisImageDataUrl || '',
    p_qris_merchant_name: config.qrisMerchantName,
    p_payment_instructions: config.paymentInstructions,
    p_whatsapp_contact: config.whatsappContact,
    p_packages: packagesWithMeta,
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function reviewAdminPaymentSubmission(
  submissionId: string,
  decision: 'approved' | 'rejected',
  adminNote = ''
): Promise<{ ok: boolean; accumulated?: boolean; expiresAt?: string | null }> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase belum dikonfigurasi.');
  }
  const token = requireAdminToken();
  const { data, error } = await client.rpc('admin_review_payment_submission', {
    p_token: token,
    p_submission_id: submissionId,
    p_decision: decision,
    p_admin_note: adminNote,
  });
  if (error) {
    throw new Error(error.message);
  }
  const raw = (data || {}) as Record<string, unknown>;
  return {
    ok: Boolean(raw.ok ?? true),
    accumulated: typeof raw.accumulated === 'boolean' ? raw.accumulated : undefined,
    expiresAt: typeof raw.expiresAt === 'string' ? raw.expiresAt : null,
  };
}

export async function grantAdminUserSubscriptionByEmail(params: {
  email: string;
  tierId: string;
  tierName: string;
  durationDays: number; // 0 = lifetime, -1 = revoke
  notes?: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase belum dikonfigurasi.');
  }
  const token = requireAdminToken();
  const { error } = await client.rpc('admin_grant_user_subscription_by_email', {
    p_token: token,
    p_email: params.email,
    p_tier_id: params.tierId,
    p_tier_name: params.tierName,
    p_duration_days: params.durationDays,
    p_notes: params.notes || '',
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function consumeAdminPaymentProof(
  submissionId: string
): Promise<{ proofImageDataUrl: string | null; viewedAt: string }> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase belum dikonfigurasi.');
  const token = requireAdminToken();
  const { data, error } = await client.rpc('admin_consume_payment_proof', {
    p_token: token,
    p_submission_id: submissionId,
  });
  if (error) throw new Error(error.message);
  const raw = (data || {}) as Record<string, unknown>;
  const storagePath =
    typeof raw.proofStoragePath === 'string' && raw.proofStoragePath.trim()
      ? raw.proofStoragePath.trim()
      : null;
  if (storagePath) {
    void client.storage.from('payment-proofs').remove([storagePath]).catch(() => {});
  }
  return {
    proofImageDataUrl:
      typeof raw.proofImageDataUrl === 'string' && raw.proofImageDataUrl.trim()
        ? raw.proofImageDataUrl
        : null,
    viewedAt: String(raw.viewedAt || new Date().toISOString()),
  };
}

export async function fetchAdminBotConfig(): Promise<AdminBotNotificationConfig> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase belum dikonfigurasi.');
  const token = requireAdminToken();
  const { data, error } = await client.rpc('admin_get_bot_config', { p_token: token });
  if (error) throw new Error(error.message);
  const raw = (data || {}) as Record<string, unknown>;
  return {
    isEnabled: Boolean(raw.isEnabled),
    telegramBotToken: String(raw.telegramBotToken || ''),
    telegramChatId: String(raw.telegramChatId || ''),
    webhookUrl: String(raw.webhookUrl || ''),
    notifyNewMember: raw.notifyNewMember !== false,
    notifyProSubmission: raw.notifyProSubmission !== false,
    notifyProApproved: raw.notifyProApproved !== false,
    notifyClientReview: Boolean(raw.notifyClientReview),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
  };
}

export async function saveAdminBotConfig(cfg: AdminBotNotificationConfig): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase belum dikonfigurasi.');
  const token = requireAdminToken();
  const { error } = await client.rpc('admin_save_bot_config', {
    p_token: token,
    p_is_enabled: cfg.isEnabled,
    p_telegram_bot_token: cfg.telegramBotToken,
    p_telegram_chat_id: cfg.telegramChatId,
    p_webhook_url: cfg.webhookUrl,
    p_notify_new_member: cfg.notifyNewMember,
    p_notify_pro_submission: cfg.notifyProSubmission,
    p_notify_pro_approved: cfg.notifyProApproved,
    p_notify_client_review: cfg.notifyClientReview,
  });
  if (error) throw new Error(error.message);
}

export async function sendAdminTestBotNotification(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase belum dikonfigurasi.');
  const token = requireAdminToken();
  const { error } = await client.rpc('admin_send_test_bot_notification', { p_token: token });
  if (error) throw new Error(error.message);
}

export interface QuickReviewPaymentResult {
  ok: boolean;
  alreadyProcessed: boolean;
  status: 'approved' | 'rejected' | 'pending';
  userEmail?: string | null;
  tierName?: string | null;
  amountIdr?: number;
  accumulated?: boolean;
  expiresAt?: string | null;
}

export async function quickReviewPaymentByTelegramKey(
  submissionId: string,
  actionKey: string,
  decision: 'approved' | 'rejected'
): Promise<QuickReviewPaymentResult> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase belum dikonfigurasi.');
  const { data, error } = await client.rpc('admin_quick_review_payment_by_key', {
    p_submission_id: submissionId,
    p_action_key: actionKey,
    p_decision: decision,
  });
  if (error) throw new Error(error.message);
  const raw = (data || {}) as Record<string, unknown>;
  const storagePath =
    typeof raw.proofStoragePath === 'string' && raw.proofStoragePath.trim()
      ? raw.proofStoragePath.trim()
      : null;
  if (storagePath) {
    void client.storage.from('payment-proofs').remove([storagePath]).catch(() => {});
  }
  return {
    ok: Boolean(raw.ok),
    alreadyProcessed: Boolean(raw.alreadyProcessed),
    status: (raw.status as QuickReviewPaymentResult['status']) || decision,
    userEmail: typeof raw.userEmail === 'string' ? raw.userEmail : null,
    tierName: typeof raw.tierName === 'string' ? raw.tierName : null,
    amountIdr: typeof raw.amountIdr === 'number' ? raw.amountIdr : 0,
    accumulated: typeof raw.accumulated === 'boolean' ? raw.accumulated : undefined,
    expiresAt: typeof raw.expiresAt === 'string' ? raw.expiresAt : null,
  };
}
