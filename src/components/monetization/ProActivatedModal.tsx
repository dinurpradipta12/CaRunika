import { useEffect, useState } from 'react';
import { CheckCircle2, Crown, Sparkles, X } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { isAdminAuthenticated } from '@/services/admin/adminService';
import { useAuthStore } from '@/stores/useAuthStore';
import { useMonetizationStore } from '@/stores/useMonetizationStore';

const SEEN_STORAGE_PREFIX = 'cozel_pro_activated_seen_v1';

const ALL_PRO_UNLOCKED_FEATURES = [
  'Cozel Assistant tanpa batas pesan & tanpa cooldown 5 jam',
  'Multi API Provider AI tanpa batas koneksi',
  'Unlimited Generate & Live View Threads + LinkedIn',
  'Unlimited Content Ideation, Tambah Cabang, Multi-Platform & Download CSV',
  'Content Phasing & Timeline + Link Publik Whiteboard',
  'Semua Tema Visual Carousel + Export Canva / PPTX Editable',
  'AI Edit Bantu di Canvas Editor Visual',
  'Unlimited Deck Harian & Link Preview Review Klien',
  'Unlimited Multi Brand Switcher Workspace',
  'Tab Content Plan & Inbox Review Klien di Pipeline',
  'Export PDF Script Reels & Mode Teleprompter Studio',
  'Akses Penuh Dashboard Content Analytics',
];

export function ProActivatedModal() {
  const hydrated = useMonetizationStore((s) => s.hydrated);
  const config = useMonetizationStore((s) => s.config);
  const subscription = useMonetizationStore((s) => s.subscription);
  const isProActive = useMonetizationStore((s) => s.isProActive);
  const latestSubmission = useMonetizationStore((s) => s.latestSubmission);
  const hydrateMonetization = useMonetizationStore((s) => s.hydrateMonetization);
  const closeUpgradeModal = useMonetizationStore((s) => s.closeUpgradeModal);
  const userId = useAuthStore((s) => s.user?.uid);
  const authStatus = useAuthStore((s) => s.status);

  const [open, setOpen] = useState(false);

  // Auto-refresh monetization state on tab focus, and poll gently while a QRIS submission is pending
  useEffect(() => {
    if (authStatus !== 'authenticated') return;

    const onFocus = () => {
      void hydrateMonetization();
    };
    window.addEventListener('focus', onFocus);

    let intervalId: number | undefined;
    if (config.isEnabled && latestSubmission?.status === 'pending') {
      intervalId = window.setInterval(() => {
        void hydrateMonetization();
      }, 15000);
    }

    return () => {
      window.removeEventListener('focus', onFocus);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, [authStatus, config.isEnabled, isProActive, latestSubmission?.status, hydrateMonetization]);

  // Show centered celebration modal once per approved activation
  useEffect(() => {
    if (!hydrated || authStatus !== 'authenticated' || !userId) return;
    if (isAdminAuthenticated()) return;
    if (!config.isEnabled || !isProActive) return;
    if (!subscription || subscription.tierId === 'free' || subscription.status !== 'active') return;

    const activationStamp = `${subscription.startsAt || ''}:${subscription.expiresAt || 'lifetime'}`;
    const seenKey = `${SEEN_STORAGE_PREFIX}:${userId}:${activationStamp}`;
    try {
      if (window.localStorage.getItem(seenKey) === '1') return;
    } catch {
      // ignore storage errors
    }

    closeUpgradeModal();
    setOpen(true);
  }, [
    hydrated,
    authStatus,
    userId,
    config.isEnabled,
    isProActive,
    subscription,
    closeUpgradeModal,
  ]);

  if (!open) return null;

  const handleClose = () => {
    if (userId) {
      const activationStamp = `${subscription.startsAt || ''}:${subscription.expiresAt || 'lifetime'}`;
      const seenKey = `${SEEN_STORAGE_PREFIX}:${userId}:${activationStamp}`;
      try {
        window.localStorage.setItem(seenKey, '1');
      } catch {
        // ignore
      }
    }
    setOpen(false);
  };

  const expiresLabel = subscription.expiresAt
    ? new Date(subscription.expiresAt).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : 'Lifetime (Aktif Selamanya)';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Akses Cozel Pro Aktif"
      onClick={handleClose}
      className="cs-backdrop-in fixed inset-0 z-[115] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="cs-modal-in flex max-h-[92vh] sm:max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] shadow-2xl"
      >
        {/* Top Celebratory Header */}
        <div className="relative border-b border-[var(--border-color)] bg-gradient-to-br from-emerald-500/10 via-[var(--accent-soft)]/35 to-amber-500/10 px-6 py-5 text-center">
          <button
            type="button"
            aria-label="Tutup modal Pro aktif"
            onClick={handleClose}
            className="absolute right-4 top-4 rounded-xl p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-primary)]/75 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/15 text-amber-700 shadow-2xs">
            <Crown className="h-6 w-6" />
          </div>

          <div className="mt-3 flex items-center justify-center gap-2">
            <Badge tone="success" className="gap-1">
              <Sparkles className="h-3 w-3" />
              <span>PRO AKTIF</span>
            </Badge>
            <Badge tone="neutral">{subscription.tierName}</Badge>
          </div>

          <h2 className="mt-2 text-lg font-extrabold tracking-tight text-[var(--text-primary)] sm:text-xl">
            Selamat! Paket Pro Kamu Sudah Aktif
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Pembayaran kamu telah diverifikasi. Seluruh fitur &amp; kuota Cozel Pro sekarang terbuka penuh untuk akunmu.
          </p>
        </div>

        {/* Body: Subscription Info + Full Feature Grid */}
        <div className="cs-scroller flex-1 space-y-4 overflow-y-auto px-6 py-4">
          <div className="grid grid-cols-1 gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-3 text-xs sm:grid-cols-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Paket Aktif
              </p>
              <p className="mt-0.5 font-bold text-[var(--text-primary)]">{subscription.tierName}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Status
              </p>
              <p className="mt-0.5 font-bold text-emerald-700">Aktif &amp; Terverifikasi</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Masa Berlaku
              </p>
              <p className="mt-0.5 font-bold text-[var(--text-primary)]">{expiresLabel}</p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--editorial-highlight)]">
              Seluruh Fitur Pro yang Sekarang Terbuka ({ALL_PRO_UNLOCKED_FEATURES.length} Fitur)
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ALL_PRO_UNLOCKED_FEATURES.map((feat, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-2 text-[11.5px] leading-snug text-[var(--text-primary)]"
                >
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{feat}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer CTA */}
        <div className="flex items-center justify-center border-t border-[var(--border-color)] bg-[var(--surface-secondary)]/45 px-6 py-3.5">
          <Button size="md" className="w-full sm:w-auto sm:min-w-[240px]" onClick={handleClose}>
            <Sparkles className="h-4 w-4" />
            <span>Mulai Pakai Fitur Pro Sekarang</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
