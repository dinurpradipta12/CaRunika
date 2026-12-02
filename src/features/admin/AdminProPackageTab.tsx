import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  Loader2,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import {
  consumeAdminPaymentProof,
  DEFAULT_MONETIZATION_CONFIG,
  fetchAdminBotConfig,
  fetchAdminMonetizationOverview,
  formatIdr,
  grantAdminUserSubscriptionByEmail,
  reviewAdminPaymentSubmission,
  saveAdminBotConfig,
  saveAdminMonetizationConfig,
  sendAdminTestBotNotification,
  type AdminBotNotificationConfig,
  type AdminUserSubscriptionRow,
  type MonetizationConfig,
  type MonetizationPackageTier,
  type PaymentSubmissionRecord,
} from '@/services/monetization/monetizationService';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useToastStore } from '@/stores/useToastStore';
import { compressImageFile } from '@/utils/imageUtils';

export function AdminProPackageTab({
  view = 'all',
}: {
  view?: 'settings' | 'members' | 'all';
}) {
  const pushToast = useToastStore((s) => s.pushToast);
  const hydrateMonetization = useMonetizationStore((s) => s.hydrateMonetization);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [config, setConfig] = useState<MonetizationConfig>(DEFAULT_MONETIZATION_CONFIG);
  const [submissions, setSubmissions] = useState<PaymentSubmissionRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<AdminUserSubscriptionRow[]>([]);

  const [previewProofUrl, setPreviewProofUrl] = useState<string | null>(null);
  const [loadingProofId, setLoadingProofId] = useState<string | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [rejectReasonById, setRejectReasonById] = useState<Record<string, string>>({});

  // Search & filter states for high-volume Approval Queue & Member Access
  const [submissionSearch, setSubmissionSearch] = useState('');
  const [submissionFilter, setSubmissionFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [memberSearch, setMemberSearch] = useState('');
  const [memberFilter, setMemberFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Bot Notification Config state
  const [botConfig, setBotConfig] = useState<AdminBotNotificationConfig>({
    isEnabled: false,
    telegramBotToken: '',
    telegramChatId: '',
    webhookUrl: '',
    notifyNewMember: true,
    notifyProSubmission: true,
    notifyProApproved: true,
    notifyClientReview: false,
  });
  const [savingBot, setSavingBot] = useState(false);
  const [testingBot, setTestingBot] = useState(false);

  // Manual Grant form
  const [grantEmail, setGrantEmail] = useState('');
  const [grantTierId, setGrantTierId] = useState('pro_monthly');
  const [grantDurationDays, setGrantDurationDays] = useState<number>(30);
  const [grantNotes, setGrantNotes] = useState('');
  const [granting, setGranting] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [data, botCfg] = await Promise.all([
        fetchAdminMonetizationOverview(),
        fetchAdminBotConfig().catch(() => null),
      ]);
      setConfig(data.config);
      setSubmissions(data.submissions);
      setSubscriptions(data.subscriptions);
      if (botCfg) setBotConfig(botCfg);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal memuat konfigurasi Pro Package. Pastikan migrasi SQL 024 & 025 sudah dijalankan.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const handleViewProofOnce = async (sub: PaymentSubmissionRecord) => {
    setLoadingProofId(sub.id);
    try {
      const res = await consumeAdminPaymentProof(sub.id);
      if (!res.proofImageDataUrl) {
        pushToast({
          title: 'Bukti sudah pernah dilihat & dihapus',
          description: 'Gambar bukti transfer otomatis terhapus dari database setelah dilihat.',
          variant: 'info',
        });
      } else {
        setPreviewProofUrl(res.proofImageDataUrl);
        pushToast({
          title: 'Bukti dibuka & otomatis dihapus dari database',
          description: 'Storage database tetap ringan.',
          variant: 'success',
        });
      }
      setSubmissions((prev) =>
        prev.map((item) =>
          item.id === sub.id
            ? {
                ...item,
                hasProofImage: false,
                proofImageDataUrl: undefined,
                proofViewedAt: res.viewedAt,
              }
            : item
        )
      );
    } catch (err) {
      // Fallback if migration 025 not yet run and inline proofImageDataUrl exists
      if (sub.proofImageDataUrl) {
        setPreviewProofUrl(sub.proofImageDataUrl);
      } else {
        pushToast({
          title: 'Gagal memuat bukti transfer',
          description: err instanceof Error ? err.message : 'Pastikan migrasi SQL 025 sudah dijalankan.',
          variant: 'error',
        });
      }
    } finally {
      setLoadingProofId(null);
    }
  };

  const handleSaveBotConfig = async (override?: AdminBotNotificationConfig) => {
    const target = override || botConfig;
    setSavingBot(true);
    try {
      await saveAdminBotConfig(target);
      pushToast({
        title: 'Pengaturan Bot Notifikasi tersimpan',
        description: target.isEnabled
          ? 'Notifikasi real-time aktif.'
          : 'Bot notifikasi dinonaktifkan.',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal menyimpan konfigurasi bot',
        description: err instanceof Error ? err.message : 'Pastikan migrasi SQL 025 sudah dijalankan.',
        variant: 'error',
      });
    } finally {
      setSavingBot(false);
    }
  };

  const handleSendTestBot = async () => {
    setTestingBot(true);
    try {
      await saveAdminBotConfig({ ...botConfig, isEnabled: true });
      setBotConfig((prev) => ({ ...prev, isEnabled: true }));
      await sendAdminTestBotNotification();
      pushToast({
        title: 'Test notifikasi terkirim!',
        description: 'Cek Telegram / Webhook kamu dalam beberapa detik.',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal mengirim test notifikasi',
        description: err instanceof Error ? err.message : 'Periksa Bot Token & Chat ID.',
        variant: 'error',
      });
    } finally {
      setTestingBot(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleQrisUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 840, 0.88);
      setConfig((prev) => ({ ...prev, qrisImageDataUrl: compressed.dataUrl }));
      pushToast({
        title: 'Gambar QRIS siap disimpan',
        description: 'Klik "Simpan Pengaturan" untuk menerapkan ke semua user.',
        variant: 'info',
      });
    } catch {
      pushToast({ title: 'Gagal membaca file gambar QRIS', variant: 'error' });
    }
  };

  const handleSaveConfig = async (override?: MonetizationConfig) => {
    const target = override || config;
    setSaving(true);
    try {
      await saveAdminMonetizationConfig(target);
      await hydrateMonetization();
      pushToast({
        title: 'Pengaturan Pro Package tersimpan',
        description: target.isEnabled
          ? 'Mode Berbayar AKTIF — seluruh kunci fitur paket Free diberlakukan.'
          : 'Mode Berbayar NONAKTIF — seluruh fitur terbuka gratis.',
        variant: 'success',
      });
      await loadOverview();
    } catch (err) {
      pushToast({
        title: 'Gagal menyimpan konfigurasi',
        description: err instanceof Error ? err.message : 'Periksa koneksi Supabase.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReviewSubmission = async (
    sub: PaymentSubmissionRecord,
    decision: 'approved' | 'rejected'
  ) => {
    setReviewingId(sub.id);
    try {
      const existingActiveSub =
        decision === 'approved'
          ? subscriptions.find(
              (s) =>
                (sub.userId && s.userId === sub.userId) ||
                (sub.userEmail && s.userEmail?.toLowerCase() === sub.userEmail.toLowerCase())
            )
          : undefined;
      const prevExpiresMs =
        existingActiveSub &&
        existingActiveSub.status === 'active' &&
        existingActiveSub.tierId !== 'free' &&
        existingActiveSub.expiresAt
          ? new Date(existingActiveSub.expiresAt).getTime()
          : 0;

      const reviewRes = await reviewAdminPaymentSubmission(
        sub.id,
        decision,
        rejectReasonById[sub.id] || ''
      );

      let wasAccumulated = Boolean(reviewRes.accumulated);
      // Fallback accumulation for instances running older SQL before migration 030
      if (
        decision === 'approved' &&
        reviewRes.accumulated === undefined &&
        prevExpiresMs > Date.now() &&
        sub.durationDays > 0 &&
        sub.userEmail
      ) {
        const remainingDays = Math.ceil((prevExpiresMs - Date.now()) / 86_400_000);
        await grantAdminUserSubscriptionByEmail({
          email: sub.userEmail,
          tierId: sub.tierId,
          tierName: sub.tierName,
          durationDays: sub.durationDays + remainingDays,
          notes: `Perpanjangan terakumulasi otomatis (${sub.durationDays} + ${remainingDays} hari)`,
        });
        wasAccumulated = true;
      }

      await hydrateMonetization();
      pushToast({
        title:
          decision === 'approved'
            ? wasAccumulated
              ? `Perpanjangan disetujui — sisa hari ${sub.tierName} terakumulasi!`
              : `Pembayaran disetujui — ${sub.tierName} aktif`
            : 'Pembayaran ditolak',
        description: sub.userEmail || sub.senderName,
        variant: decision === 'approved' ? 'success' : 'warning',
      });
      await loadOverview();
    } catch (err) {
      pushToast({
        title: 'Gagal memproses approval',
        description: err instanceof Error ? err.message : 'Coba ulangi.',
        variant: 'error',
      });
    } finally {
      setReviewingId(null);
    }
  };

  const handleManualGrant = async () => {
    if (!grantEmail.trim()) {
      pushToast({ title: 'Masukkan email akun user', variant: 'warning' });
      return;
    }
    setGranting(true);
    try {
      const matchedTier = config.packages.find((p) => p.id === grantTierId);
      const resolvedTierName =
        grantDurationDays < 0
          ? 'Free'
          : grantTierId === 'pro_lifetime'
            ? matchedTier?.name || 'Pro Lifetime'
            : matchedTier?.name || 'Pro';
      await grantAdminUserSubscriptionByEmail({
        email: grantEmail.trim(),
        tierId: grantDurationDays < 0 ? 'free' : grantTierId,
        tierName: resolvedTierName,
        durationDays: grantDurationDays,
        notes: grantNotes.trim(),
      });
      await hydrateMonetization();
      pushToast({
        title:
          grantDurationDays < 0
            ? 'Akses Pro dicabut ke Free'
            : `Akses ${matchedTier?.name || 'Pro'} berhasil diaktifkan`,
        description: grantEmail.trim(),
        variant: 'success',
      });
      setGrantEmail('');
      setGrantNotes('');
      await loadOverview();
    } catch (err) {
      pushToast({
        title: 'Gagal mengubah akses user',
        description: err instanceof Error ? err.message : 'Pastikan email sudah terdaftar.',
        variant: 'error',
      });
    } finally {
      setGranting(false);
    }
  };

  const updatePackage = (index: number, patch: Partial<MonetizationPackageTier>) => {
    setConfig((prev) => ({
      ...prev,
      packages: prev.packages.map((p, idx) => (idx === index ? { ...p, ...patch } : p)),
    }));
  };

  const pendingCount = submissions.filter((s) => s.status === 'pending').length;
  const activeMembersCount = useMemo(
    () =>
      subscriptions.filter((s) => {
        if (s.tierId === 'free' || s.status !== 'active') return false;
        if (!s.expiresAt) return true;
        return new Date(s.expiresAt).getTime() > Date.now();
      }).length,
    [subscriptions]
  );

  const filteredSubmissions = useMemo(() => {
    const q = submissionSearch.trim().toLowerCase();
    return submissions.filter((sub) => {
      if (submissionFilter !== 'all' && sub.status !== submissionFilter) return false;
      if (!q) return true;
      return (
        (sub.userEmail || '').toLowerCase().includes(q) ||
        (sub.userName || '').toLowerCase().includes(q) ||
        (sub.senderName || '').toLowerCase().includes(q) ||
        (sub.tierName || '').toLowerCase().includes(q)
      );
    });
  }, [submissions, submissionFilter, submissionSearch]);

  const filteredSubscriptions = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return subscriptions.filter((sub) => {
      const isActive =
        sub.tierId !== 'free' &&
        sub.status === 'active' &&
        (!sub.expiresAt || new Date(sub.expiresAt).getTime() > Date.now());
      if (memberFilter === 'active' && !isActive) return false;
      if (memberFilter === 'inactive' && isActive) return false;
      if (!q) return true;
      return (
        (sub.userEmail || '').toLowerCase().includes(q) ||
        (sub.userId || '').toLowerCase().includes(q) ||
        (sub.tierName || '').toLowerCase().includes(q)
      );
    });
  }, [subscriptions, memberFilter, memberSearch]);

  const showSettings = view === 'settings' || view === 'all';
  const showMembers = view === 'members' || view === 'all';

  return (
    <div className="space-y-5">
      {/* Header Status + Refresh */}
      {showSettings ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Crown className="h-4 w-4 text-amber-600" />
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Kontrol Pro Package &amp; Pembayaran QRIS
              </h2>
              <Badge tone={config.isEnabled ? 'warning' : 'success'}>
                {config.isEnabled ? 'Mode Berbayar AKTIF' : 'Mode Gratis / Beta'}
              </Badge>
              {pendingCount > 0 ? (
                <Badge tone="accent">{pendingCount} Menunggu Approval</Badge>
              ) : null}
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Aktifkan saklar di bawah untuk mengunci 14 fitur Pro bagi user yang belum berlangganan. Seluruh verifikasi kuota &amp; status langganan dikunci penuh di server Supabase.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button size="xs" variant="outline" onClick={() => void loadOverview()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
            <Button size="sm" onClick={() => void handleSaveConfig()} disabled={saving || loading}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              <span>Simpan Pengaturan</span>
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <UserCheck className="h-4 w-4 text-[var(--editorial-highlight)]" />
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Member Pro &amp; Antrean Approval Pembayaran QRIS
              </h2>
              <Badge tone="success">{activeMembersCount} Member Aktif</Badge>
              {pendingCount > 0 ? (
                <Badge tone="warning">{pendingCount} Pending Approval</Badge>
              ) : null}
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Verifikasi bukti transfer QRIS dari user serta kelola masa aktif atau grant akses Pro manual untuk akun terdaftar.
            </p>
          </div>

          <Button size="xs" variant="outline" onClick={() => void loadOverview()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Data</span>
          </Button>
        </div>
      )}

      {errorMsg ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-800">
          <p className="font-bold">Gagal terhubung ke tabel Pro Package</p>
          <p className="mt-1">{errorMsg}</p>
        </div>
      ) : null}

      {/* Main 2-Column Workspace Layout */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        {/* LEFT COLUMN (Settings: 7 cols Config/QRIS/Packages) */}
        {showSettings ? (
        <div className="space-y-5 xl:col-span-7">
          {/* Section 1: Master Toggle + QRIS Setup (Compact Side-by-Side) */}
          <section className="space-y-4 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-xs">
            <div className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-3.5">
              <div className="space-y-1">
                <p className="font-bold text-[var(--text-primary)]">
                  Aktifkan Mode Berbayar (Pro Package)
                </p>
                <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  Jika <strong>ON</strong>, user tanpa langganan aktif otomatis dibatasi oleh paket Free (100 pesan Assistant/5 jam, 1 API Key, 10x Threads/LinkedIn, 2x Ideation, 3 tema Carousel, 5 deck/hari, 2 Brand, serta fitur Pro terkunci).
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.isEnabled}
                onClick={() => {
                  const next = { ...config, isEnabled: !config.isEnabled };
                  setConfig(next);
                  void handleSaveConfig(next);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  config.isEnabled ? 'bg-amber-600' : 'bg-[var(--border-color)]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    config.isEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/35 p-3">
              <div className="space-y-0.5">
                <p className="font-semibold text-[var(--text-primary)]">
                  Kode Unik Verifikasi (3 Digit Acak)
                </p>
                <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  Jika <strong>ON</strong>, nominal transfer ditambah 3 digit unik (mis. +Rp 395) agar mudah dicek di mutasi. Jika <strong>OFF</strong>, user transfer sesuai harga pas paket.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.useUniqueCode}
                onClick={() => {
                  const next = { ...config, useUniqueCode: !config.useUniqueCode };
                  setConfig(next);
                  void handleSaveConfig(next);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  config.useUniqueCode ? 'bg-[var(--accent-color)]' : 'bg-[var(--border-color)]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    config.useUniqueCode ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="space-y-3 md:col-span-7">
                <label className="block space-y-1">
                  <span className="font-semibold text-[var(--text-secondary)]">Nama Merchant QRIS</span>
                  <input
                    type="text"
                    value={config.qrisMerchantName}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, qrisMerchantName: e.target.value }))
                    }
                    placeholder="Contoh: Cozel Studio Official"
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    Nomor WhatsApp Konfirmasi Admin (opsional)
                  </span>
                  <input
                    type="text"
                    value={config.whatsappContact}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, whatsappContact: e.target.value }))
                    }
                    placeholder="Contoh: 6281234567890"
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    Instruksi Pembayaran untuk User
                  </span>
                  <textarea
                    rows={3}
                    value={config.paymentInstructions}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, paymentInstructions: e.target.value }))
                    }
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                </label>
              </div>

              {/* Compact QRIS Upload Preview */}
              <div className="flex flex-col justify-between gap-2 rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--surface-secondary)]/45 p-3 md:col-span-5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-primary)]">
                  <QrCode className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                  <span>Gambar QRIS</span>
                </div>

                {config.qrisImageDataUrl ? (
                  <div className="space-y-2 text-center">
                    <img
                      src={config.qrisImageDataUrl}
                      alt="Preview QRIS Admin"
                      className="mx-auto max-h-44 w-auto rounded-xl border border-[var(--border-color)] bg-white p-1.5 shadow-2xs"
                    />
                    <div className="flex items-center justify-center gap-1.5">
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-semibold hover:border-[var(--accent-color)]">
                        <Upload className="h-3 w-3" />
                        Ganti
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleQrisUpload(e)}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setConfig((prev) => ({ ...prev, qrisImageDataUrl: null }))}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        Hapus
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="flex flex-1 cursor-pointer flex-col items-center justify-center gap-1.5 py-6 text-center">
                    <Upload className="h-6 w-6 text-[var(--text-muted)]" />
                    <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                      Upload QRIS (PNG/JPG)
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleQrisUpload(e)}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>
          </section>

          {/* Section 2: Package Tiers Editor (2-col grid inside left column) */}
          <section className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-[var(--text-primary)]">Daftar Paket &amp; Harga</h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Atur nama paket, nominal harga (Rp), durasi aktif (0 = Lifetime), dan daftar benefit (1 baris = 1 poin).
                </p>
              </div>
              <Button
                size="xs"
                variant="outline"
                onClick={() =>
                  setConfig((prev) => ({
                    ...prev,
                    packages: [
                      ...prev.packages,
                      {
                        id: `pro_custom_${Date.now().toString(36)}`,
                        name: 'Pro Tahunan',
                        tagline: 'Akses penuh 1 tahun penuh',
                        priceIdr: 799000,
                        durationDays: 365,
                        badge: 'Best Value',
                        highlights: ['Semua fitur Pro aktif selama 365 hari'],
                      },
                    ],
                  }))
                }
              >
                <Plus className="h-3 w-3" />
                <span>Tambah Paket</span>
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {config.packages.map((pkg, idx) => (
                <div
                  key={pkg.id}
                  className="space-y-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/45 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={pkg.name}
                      onChange={(e) => updatePackage(idx, { name: e.target.value })}
                      className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1 font-bold text-[var(--text-primary)]"
                    />
                    {pkg.id !== 'free' ? (
                      <button
                        type="button"
                        title="Hapus paket"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            packages: prev.packages.filter((_, i) => i !== idx),
                          }))
                        }
                        className="rounded-lg p-1 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-0.5">
                      <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                        Harga (Rp)
                      </span>
                      <input
                        type="number"
                        min={0}
                        disabled={pkg.id === 'free'}
                        value={pkg.priceIdr}
                        onChange={(e) =>
                          updatePackage(idx, { priceIdr: Number(e.target.value) || 0 })
                        }
                        className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1 text-xs disabled:opacity-60"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                        Durasi (Hari, 0=Lifetime)
                      </span>
                      <input
                        type="number"
                        min={0}
                        disabled={pkg.id === 'free'}
                        value={pkg.durationDays}
                        onChange={(e) =>
                          updatePackage(idx, {
                            durationDays: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1 text-xs disabled:opacity-60"
                      />
                    </label>
                  </div>

                  <label className="block space-y-0.5">
                    <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                      Tagline
                    </span>
                    <input
                      type="text"
                      value={pkg.tagline}
                      onChange={(e) => updatePackage(idx, { tagline: e.target.value })}
                      className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1 text-xs"
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                      Benefit (1 baris per poin)
                    </span>
                    <textarea
                      rows={4}
                      value={pkg.highlights.join('\n')}
                      onChange={(e) =>
                        updatePackage(idx, {
                          highlights: e.target.value
                            .split('\n')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1 text-[11px]"
                    />
                  </label>
                </div>
              ))}
            </div>
          </section>
        </div>
        ) : null}

        {/* Dedicated Members & Approval Columns when view === 'members' or 'all' */}
        {showMembers ? (
          <>
          {/* Section 3: QRIS Payment Approval Queue */}
          <section
            className={`space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-xs ${
              view === 'members' ? 'xl:col-span-6' : 'xl:col-span-5'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-600" />
                <h3 className="font-bold text-[var(--text-primary)]">
                  Antrean Approval Pembayaran QRIS ({filteredSubmissions.length}/{submissions.length})
                </h3>
              </div>
              {pendingCount > 0 ? <Badge tone="warning">{pendingCount} Pending</Badge> : null}
            </div>

            {submissions.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[180px] flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="search"
                    value={submissionSearch}
                    onChange={(e) => setSubmissionSearch(e.target.value)}
                    placeholder="Cari email, pengirim, paket..."
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] py-1.5 pl-8 pr-2.5 text-xs"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      ['all', 'Semua'],
                      ['pending', 'Pending'],
                      ['approved', 'Disetujui'],
                      ['rejected', 'Ditolak'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSubmissionFilter(key)}
                      className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition cursor-pointer ${
                        submissionFilter === key
                          ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                          : 'bg-[var(--surface-secondary)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {filteredSubmissions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-color)] p-6 text-center text-[var(--text-muted)]">
                {submissions.length === 0
                  ? 'Belum ada pengajuan bukti transfer QRIS dari user.'
                  : 'Tidak ada pengajuan QRIS yang cocok dengan filter.'}
              </div>
            ) : (
              <div className={`${view === 'members' ? 'max-h-[620px]' : 'max-h-[420px]'} space-y-2.5 overflow-y-auto pr-1 cs-scroller`}>
                {filteredSubmissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="space-y-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/35 p-3"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-bold text-[var(--text-primary)]">
                            {sub.userEmail || sub.userName || sub.userId}
                          </span>
                          <Badge
                            tone={
                              sub.status === 'approved'
                                ? 'success'
                                : sub.status === 'rejected'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {sub.status === 'approved'
                              ? 'Disetujui'
                              : sub.status === 'rejected'
                                ? 'Ditolak'
                                : 'Menunggu'}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          <strong>{sub.tierName}</strong> ({sub.durationDays || 'Lifetime'} hr) •{' '}
                          <strong>{formatIdr(sub.amountIdr)}</strong>
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Pengirim: {sub.senderName}
                          {sub.notes ? ` • ${sub.notes}` : ''}
                        </p>
                        <div className="pt-1">
                          {sub.hasProofImage || sub.proofImageDataUrl ? (
                            <button
                              type="button"
                              disabled={loadingProofId === sub.id}
                              onClick={() => void handleViewProofOnce(sub)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-color)]/40 bg-[var(--accent-soft)]/50 px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)] cursor-pointer disabled:opacity-50"
                            >
                              {loadingProofId === sub.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Eye className="h-3 w-3 text-[var(--editorial-highlight)]" />
                              )}
                              <span>Lihat Bukti (1x Lihat &amp; Auto-Hapus)</span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)]">
                              <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                              Bukti sudah dilihat &amp; dihapus dari database
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {sub.status === 'pending' ? (
                      <div className="space-y-1.5 border-t border-[var(--border-color)]/60 pt-2">
                        <input
                          type="text"
                          value={rejectReasonById[sub.id] || ''}
                          onChange={(e) =>
                            setRejectReasonById((prev) => ({ ...prev, [sub.id]: e.target.value }))
                          }
                          placeholder="Catatan / alasan (opsional)"
                          className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px]"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="xs"
                            variant="outline"
                            disabled={reviewingId === sub.id}
                            onClick={() => void handleReviewSubmission(sub, 'rejected')}
                          >
                            <XCircle className="h-3.5 w-3.5 text-rose-600" />
                            <span>Tolak</span>
                          </Button>
                          <Button
                            size="xs"
                            disabled={reviewingId === sub.id}
                            onClick={() => void handleReviewSubmission(sub, 'approved')}
                          >
                            {reviewingId === sub.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            )}
                            <span>Approve Pro</span>
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Section 4: Active Pro Members & Manual Grant / Revoke */}
          <section
            className={`space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-xs ${
              view === 'members' ? 'xl:col-span-6' : 'xl:col-span-5'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[var(--editorial-highlight)]" />
                <h3 className="font-bold text-[var(--text-primary)]">
                  Kelola Akses Member Pro &amp; Grant Manual
                </h3>
              </div>
              <Badge tone="success">{activeMembersCount} Aktif</Badge>
            </div>

            <div className="space-y-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/45 p-3">
              <input
                type="email"
                value={grantEmail}
                onChange={(e) => setGrantEmail(e.target.value)}
                placeholder="Email akun user..."
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={grantTierId}
                  onChange={(e) => {
                    const nextTierId = e.target.value;
                    setGrantTierId(nextTierId);
                    if (nextTierId === 'pro_lifetime') {
                      setGrantDurationDays(0);
                    } else {
                      const matched = config.packages.find((p) => p.id === nextTierId);
                      if (matched) {
                        setGrantDurationDays(matched.durationDays);
                      }
                    }
                  }}
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1.5 text-xs"
                >
                  {config.packages
                    .filter((p) => p.id !== 'free')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  {!config.packages.some(
                    (p) => p.id === 'pro_lifetime' || (p.id !== 'free' && p.durationDays === 0)
                  ) ? (
                    <option value="pro_lifetime">Pro Lifetime</option>
                  ) : null}
                </select>
                <select
                  value={grantDurationDays}
                  onChange={(e) => setGrantDurationDays(Number(e.target.value))}
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1.5 text-xs"
                >
                  <option value={30}>30 Hari</option>
                  <option value={90}>90 Hari</option>
                  <option value={365}>365 Hari</option>
                  <option value={0}>Lifetime</option>
                  <option value={-1}>Revoke ke Free</option>
                </select>
              </div>
              <Button
                size="xs"
                className="w-full"
                onClick={() => void handleManualGrant()}
                disabled={granting}
              >
                {granting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                <span>Terapkan Akses</span>
              </Button>
            </div>

            {subscriptions.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <div className="relative min-w-[160px] flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="search"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Cari email atau paket member..."
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] py-1.5 pl-8 pr-2.5 text-xs"
                  />
                </div>
                <div className="flex items-center gap-1">
                  {(
                    [
                      ['all', `Semua (${subscriptions.length})`],
                      ['active', `Aktif (${activeMembersCount})`],
                      ['inactive', 'Nonaktif'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setMemberFilter(key)}
                      className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition cursor-pointer ${
                        memberFilter === key
                          ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                          : 'bg-[var(--surface-secondary)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {filteredSubscriptions.length > 0 ? (
              <div className={`${view === 'members' ? 'max-h-[540px]' : 'max-h-[340px]'} space-y-2 overflow-y-auto pr-1 cs-scroller`}>
                {filteredSubscriptions.map((sub) => (
                  <div
                    key={sub.userId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/30 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--text-primary)]">
                        {sub.userEmail || sub.userId}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[var(--text-muted)]">
                        <span>{sub.tierName}</span>
                        <span>•</span>
                        <span>
                          {sub.tierId === 'free'
                            ? 'Free'
                            : sub.expiresAt
                              ? `s/d ${new Date(sub.expiresAt).toLocaleDateString('id-ID')}`
                              : 'Lifetime'}
                        </span>
                        <Badge
                          tone={
                            sub.status === 'active' && sub.tierId !== 'free'
                              ? 'success'
                              : 'neutral'
                          }
                        >
                          {sub.status}
                        </Badge>
                      </div>
                    </div>

                    {sub.tierId !== 'free' && sub.status === 'active' && sub.userEmail ? (
                      <button
                        type="button"
                        onClick={() =>
                          void grantAdminUserSubscriptionByEmail({
                            email: sub.userEmail!,
                            tierId: 'free',
                            tierName: 'Free',
                            durationDays: -1,
                            notes: 'Revoked from Admin Console',
                          }).then(() => {
                            pushToast({
                              title: 'Akses Pro dicabut',
                              description: sub.userEmail || '',
                              variant: 'warning',
                            });
                            void loadOverview();
                          })
                        }
                        className="shrink-0 rounded-lg border border-rose-500/30 px-2 py-1 text-[10.5px] font-semibold text-rose-700 hover:bg-rose-500/10 cursor-pointer"
                      >
                        Revoke
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-center text-[11px] text-[var(--text-muted)]">
                {subscriptions.length === 0
                  ? 'Belum ada member Pro terdaftar.'
                  : 'Tidak ada member yang cocok dengan filter.'}
              </p>
            )}
          </section>
          </>
        ) : null}

        {/* RIGHT COLUMN FOR SETTINGS VIEW: Bot Notifikasi Real-Time Telegram */}
        {showSettings ? (
          <div className="space-y-5 xl:col-span-5">
          {/* Section 5: Bot Notifikasi Real-Time Telegram (Langsung dari Cozel) */}
          <section className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 font-bold text-[var(--text-primary)]">
                  <BellRing className="h-4 w-4 text-[var(--editorial-highlight)]" />
                  <span>Bot Notifikasi Telegram (Langsung dari Cozel)</span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Notifikasi dikirim langsung dari server Cozel ke Telegram kamu — tanpa n8n, tanpa Discord, tanpa webhook pihak ketiga.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={botConfig.isEnabled}
                onClick={() => {
                  const next = { ...botConfig, isEnabled: !botConfig.isEnabled };
                  setBotConfig(next);
                  void handleSaveBotConfig(next);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  botConfig.isEnabled ? 'bg-[var(--accent-color)]' : 'bg-[var(--border-color)]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    botConfig.isEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                <p className="font-semibold text-[var(--text-primary)]">
                  Setup 3 langkah (langsung dari Cozel ke Telegram):
                </p>
                <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                  <li>
                    Buka Telegram → chat <strong>@BotFather</strong> → kirim <code>/newbot</code> → salin <strong>Bot Token</strong>.
                  </li>
                  <li>
                    Chat <strong>@userinfobot</strong> → klik Start → salin angka <strong>Id</strong> kamu ke kolom Chat ID.
                  </li>
                  <li>
                    Buka bot baru kamu di Telegram lalu klik <strong>Start</strong> sekali, lalu klik <strong>Kirim Test Notif</strong> di bawah.
                  </li>
                </ol>
              </div>

              <label className="block space-y-0.5">
                <span className="text-[10.5px] font-semibold text-[var(--text-secondary)]">
                  Telegram Bot Token
                </span>
                <input
                  type="password"
                  value={botConfig.telegramBotToken}
                  onChange={(e) =>
                    setBotConfig((prev) => ({
                      ...prev,
                      telegramBotToken: e.target.value,
                      webhookUrl: '',
                    }))
                  }
                  placeholder="123456789:AAHxxxxxxxxxxxxxxxxxxxx"
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 font-mono text-[11px]"
                />
              </label>

              <label className="block space-y-0.5">
                <span className="text-[10.5px] font-semibold text-[var(--text-secondary)]">
                  Telegram Chat ID (angka dari @userinfobot)
                </span>
                <input
                  type="text"
                  value={botConfig.telegramChatId}
                  onChange={(e) =>
                    setBotConfig((prev) => ({
                      ...prev,
                      telegramChatId: e.target.value,
                      webhookUrl: '',
                    }))
                  }
                  placeholder="Contoh: 512345678"
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 font-mono text-[11px]"
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-[var(--text-primary)]">
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={botConfig.notifyNewMember}
                    onChange={(e) =>
                      setBotConfig((prev) => ({ ...prev, notifyNewMember: e.target.checked }))
                    }
                  />
                  <span>Member Baru</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={botConfig.notifyProSubmission}
                    onChange={(e) =>
                      setBotConfig((prev) => ({ ...prev, notifyProSubmission: e.target.checked }))
                    }
                  />
                  <span>Pengajuan Pro QRIS</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={botConfig.notifyProApproved}
                    onChange={(e) =>
                      setBotConfig((prev) => ({ ...prev, notifyProApproved: e.target.checked }))
                    }
                  />
                  <span>Pro Aktif</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button
                size="xs"
                variant="outline"
                disabled={testingBot}
                onClick={() => void handleSendTestBot()}
              >
                {testingBot ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>Kirim Test Notif</span>
              </Button>
              <Button
                size="xs"
                disabled={savingBot}
                onClick={() => void handleSaveBotConfig()}
              >
                {savingBot ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>Simpan Bot</span>
              </Button>
            </div>
          </section>
        </div>
        ) : null}
      </div>

      {/* Lightbox Preview for Payment Proof (Already Purged from DB) */}
      {previewProofUrl ? (
        <div
          onClick={() => setPreviewProofUrl(null)}
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4"
        >
          <div
            className="relative max-h-[88vh] max-w-2xl space-y-2 rounded-2xl bg-white p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-color)] pb-2 text-xs">
              <span className="font-semibold text-emerald-700">
                Bukti Transfer (Sudah otomatis dihapus dari database setelah dibuka)
              </span>
              <button
                type="button"
                onClick={() => setPreviewProofUrl(null)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={previewProofUrl}
              alt="Bukti Transfer QRIS"
              className="mx-auto max-h-[76vh] rounded-xl object-contain"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
