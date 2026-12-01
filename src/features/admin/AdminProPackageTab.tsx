import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Crown,
  Loader2,
  Plus,
  QrCode,
  RefreshCw,
  Save,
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
  DEFAULT_MONETIZATION_CONFIG,
  fetchAdminMonetizationOverview,
  formatIdr,
  grantAdminUserSubscriptionByEmail,
  reviewAdminPaymentSubmission,
  saveAdminMonetizationConfig,
  type AdminUserSubscriptionRow,
  type MonetizationConfig,
  type MonetizationPackageTier,
  type PaymentSubmissionRecord,
} from '@/services/monetization/monetizationService';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useToastStore } from '@/stores/useToastStore';
import { compressImageFile } from '@/utils/imageUtils';

export function AdminProPackageTab() {
  const pushToast = useToastStore((s) => s.pushToast);
  const hydrateMonetization = useMonetizationStore((s) => s.hydrateMonetization);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [config, setConfig] = useState<MonetizationConfig>(DEFAULT_MONETIZATION_CONFIG);
  const [submissions, setSubmissions] = useState<PaymentSubmissionRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<AdminUserSubscriptionRow[]>([]);

  const [previewProofUrl, setPreviewProofUrl] = useState<string | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [rejectReasonById, setRejectReasonById] = useState<Record<string, string>>({});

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
      const data = await fetchAdminMonetizationOverview();
      setConfig(data.config);
      setSubmissions(data.submissions);
      setSubscriptions(data.subscriptions);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal memuat konfigurasi Pro Package. Pastikan migrasi SQL 024 sudah dijalankan.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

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
      await reviewAdminPaymentSubmission(sub.id, decision, rejectReasonById[sub.id] || '');
      await hydrateMonetization();
      pushToast({
        title:
          decision === 'approved'
            ? `Pembayaran disetujui — ${sub.tierName} aktif`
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
      await grantAdminUserSubscriptionByEmail({
        email: grantEmail.trim(),
        tierId: grantDurationDays < 0 ? 'free' : grantTierId,
        tierName: grantDurationDays < 0 ? 'Free' : matchedTier?.name || 'Pro',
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

  return (
    <div className="space-y-5">
      {/* Header Status + Refresh */}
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

      {errorMsg ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-800">
          <p className="font-bold">Gagal terhubung ke tabel Pro Package</p>
          <p className="mt-1">{errorMsg}</p>
        </div>
      ) : null}

      {/* Main 2-Column Workspace Layout */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        {/* LEFT COLUMN (7 cols): Config, QRIS, and Packages */}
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

        {/* RIGHT COLUMN (5 cols): Payment Approvals + Member Access */}
        <div className="space-y-5 xl:col-span-5">
          {/* Section 3: QRIS Payment Approval Queue */}
          <section className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-600" />
                <h3 className="font-bold text-[var(--text-primary)]">
                  Antrean Approval Pembayaran QRIS ({submissions.length})
                </h3>
              </div>
              {pendingCount > 0 ? <Badge tone="warning">{pendingCount} Pending</Badge> : null}
            </div>

            {submissions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-color)] p-6 text-center text-[var(--text-muted)]">
                Belum ada pengajuan bukti transfer QRIS dari user.
              </div>
            ) : (
              <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1 cs-scroller">
                {submissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="space-y-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/35 p-3"
                  >
                    <div className="flex items-start gap-3">
                      {sub.proofImageDataUrl ? (
                        <button
                          type="button"
                          onClick={() => setPreviewProofUrl(sub.proofImageDataUrl || null)}
                          className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-[var(--border-color)] bg-white cursor-pointer hover:opacity-90"
                          title="Klik untuk memperbesar bukti transfer"
                        >
                          <img
                            src={sub.proofImageDataUrl}
                            alt="Bukti bayar"
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ) : null}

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
          <section className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-xs">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-[var(--editorial-highlight)]" />
              <h3 className="font-bold text-[var(--text-primary)]">
                Kelola Akses Member Pro &amp; Grant Manual
              </h3>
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
                  onChange={(e) => setGrantTierId(e.target.value)}
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1.5 text-xs"
                >
                  {config.packages
                    .filter((p) => p.id !== 'free')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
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
              <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1 cs-scroller">
                {subscriptions.map((sub) => (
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
                Belum ada member Pro terdaftar.
              </p>
            )}
          </section>
        </div>
      </div>

      {/* Lightbox Preview for Payment Proof */}
      {previewProofUrl ? (
        <div
          onClick={() => setPreviewProofUrl(null)}
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4"
        >
          <div className="relative max-h-[85vh] max-w-2xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewProofUrl(null)}
              className="absolute -right-3 -top-3 rounded-full bg-white p-1.5 text-black shadow-lg cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={previewProofUrl}
              alt="Bukti Transfer QRIS"
              className="max-h-[82vh] rounded-2xl bg-white object-contain shadow-2xl"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
