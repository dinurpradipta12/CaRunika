import { useMemo, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Crown,
  Loader2,
  MessageCircle,
  QrCode,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import {
  computeProSubscriptionBadgeInfo,
  formatIdr,
  PRO_FEATURE_DESCRIPTIONS,
  submitQrisPaymentProof,
  type MonetizationPackageTier,
} from '@/services/monetization/monetizationService';
import { useAuthStore } from '@/stores/useAuthStore';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useToastStore } from '@/stores/useToastStore';
import { compressImageFile } from '@/utils/imageUtils';

export function UpgradeProModal() {
  const open = useMonetizationStore((s) => s.upgradeModalOpen);
  const featureReason = useMonetizationStore((s) => s.upgradeFeatureReason);
  const config = useMonetizationStore((s) => s.config);
  const latestSubmission = useMonetizationStore((s) => s.latestSubmission);
  const subscription = useMonetizationStore((s) => s.subscription);
  const isProActive = useMonetizationStore((s) => s.isProActive);
  const proInfo = computeProSubscriptionBadgeInfo(subscription, isProActive);
  const closeUpgradeModal = useMonetizationStore((s) => s.closeUpgradeModal);
  const hydrateMonetization = useMonetizationStore((s) => s.hydrateMonetization);
  const authStatus = useAuthStore((s) => s.status);
  const userEmail = useAuthStore((s) => s.user?.email);
  const pushToast = useToastStore((s) => s.pushToast);

  const [selectedTier, setSelectedTier] = useState<MonetizationPackageTier | null>(null);
  const [senderName, setSenderName] = useState('');
  const [notes, setNotes] = useState('');
  const [proofDataUrl, setProofDataUrl] = useState<string | null>(null);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const uniqueCode = useMemo(() => {
    if (!selectedTier || !config.useUniqueCode) return 0;
    return Math.floor(101 + Math.random() * 888);
  }, [selectedTier, config.useUniqueCode]);

  if (!open) return null;

  const reasonMeta = featureReason ? PRO_FEATURE_DESCRIPTIONS[featureReason] : null;
  const totalAmount = selectedTier ? selectedTier.priceIdr + uniqueCode : 0;

  const handleProofUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingProof(true);
    try {
      const compressed = await compressImageFile(file, 960, 0.8);
      setProofDataUrl(compressed.dataUrl);
    } catch {
      pushToast({
        title: 'Gagal membaca gambar bukti bayar',
        description: 'Gunakan file PNG atau JPG.',
        variant: 'error',
      });
    } finally {
      setUploadingProof(false);
    }
  };

  const handleSubmitPayment = async () => {
    if (!selectedTier) return;
    if (authStatus !== 'authenticated') {
      pushToast({
        title: 'Login diperlukan',
        description: 'Silakan login dengan akun Google terlebih dahulu sebelum mengirim bukti transfer.',
        variant: 'warning',
      });
      return;
    }
    if (!senderName.trim()) {
      pushToast({ title: 'Nama pengirim wajib diisi', variant: 'warning' });
      return;
    }
    if (!proofDataUrl) {
      pushToast({ title: 'Upload screenshot bukti transfer QRIS', variant: 'warning' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitQrisPaymentProof({
        tierId: selectedTier.id,
        tierName: selectedTier.name,
        amountIdr: totalAmount,
        uniqueCode,
        durationDays: selectedTier.durationDays,
        senderName: senderName.trim(),
        proofImageDataUrl: proofDataUrl,
        notes: notes.trim(),
      });
      if (!res.ok) {
        pushToast({
          title: 'Gagal mengirim bukti pembayaran',
          description: res.error || 'Coba ulangi beberapa saat lagi.',
          variant: 'error',
        });
        return;
      }
      await hydrateMonetization();
      setSelectedTier(null);
      setSenderName('');
      setNotes('');
      setProofDataUrl(null);
      pushToast({
        title: 'Bukti pembayaran berhasil dikirim!',
        description: 'Admin akan memverifikasi dan mengaktifkan akses Pro kamu segera.',
        variant: 'success',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const waDigits = (config.whatsappContact || '').replace(/[^0-9]/g, '');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Upgrade ke Cozel Pro"
      onClick={closeUpgradeModal}
      className="cs-backdrop-in fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="cs-modal-in flex max-h-[92vh] sm:max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] px-5 py-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-amber-800">
                <Crown className="h-3 w-3" />
                Cozel Pro Package
              </span>
              {isProActive ? <Badge tone="success">Pro Aktif</Badge> : null}
            </div>
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              {selectedTier
                ? proInfo.hasProBadge
                  ? `Perpanjang QRIS — ${selectedTier.name}`
                  : `Pembayaran QRIS — ${selectedTier.name}`
                : proInfo.hasProBadge
                  ? 'Perpanjang Langganan Cozel Pro'
                  : 'Buka Seluruh Fitur Produksi Cozel'}
            </h2>
            {proInfo.hasProBadge && !selectedTier ? (
              <p className="text-xs text-emerald-700">
                Paket aktif saat ini: <strong>{proInfo.tierName}</strong> ({proInfo.remainingLabel}).
                Durasi paket baru akan <strong>otomatis diakumulasikan</strong> ke sisa masa aktifmu.
              </p>
            ) : reasonMeta && !selectedTier ? (
              <p className="text-xs text-[var(--text-secondary)]">
                <strong>{reasonMeta.title}:</strong> {reasonMeta.summary}
              </p>
            ) : null}
          </div>

          <button
            type="button"
            aria-label="Tutup modal upgrade"
            onClick={closeUpgradeModal}
            className="rounded-xl p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="cs-scroller flex-1 space-y-4 overflow-y-auto p-5">
          {/* Latest submission status banner */}
          {latestSubmission && latestSubmission.status === 'pending' ? (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-900">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-bold">Menunggu Verifikasi Pembayaran ({latestSubmission.tierName})</p>
                <p>
                  Bukti transfer atas nama <strong>{latestSubmission.senderName}</strong> sebesar{' '}
                  <strong>{formatIdr(latestSubmission.amountIdr)}</strong> sedang dicek admin. Akses Pro akan terbuka otomatis setelah disetujui.
                </p>
              </div>
            </div>
          ) : latestSubmission && latestSubmission.status === 'rejected' ? (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-900">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-bold">Pengajuan Sebelumnya Ditolak</p>
                <p>
                  {latestSubmission.adminNote ||
                    'Nominal atau bukti transfer belum sesuai. Silakan kirim ulang bukti pembayaran yang valid.'}
                </p>
              </div>
            </div>
          ) : null}

          {!selectedTier ? (
            /* Step 1: Package Selection Grid */
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {config.packages.map((pkg) => {
                const isFree = pkg.id === 'free' || pkg.priceIdr <= 0;
                const isPopular = /populer|pro_monthly/i.test(`${pkg.badge || ''} ${pkg.id}`);
                return (
                  <div
                    key={pkg.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 ${
                      isPopular
                        ? 'border-[var(--accent-color)] bg-[var(--accent-soft)]/25 ring-1 ring-[var(--accent-color)]/20'
                        : 'border-[var(--border-color)] bg-[var(--surface-primary)]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-[var(--text-primary)]">{pkg.name}</h3>
                        {pkg.badge ? (
                          <Badge tone={isPopular ? 'accent' : 'neutral'}>{pkg.badge}</Badge>
                        ) : null}
                      </div>
                      <div>
                        <p className="text-2xl font-extrabold text-[var(--text-primary)]">
                          {isFree ? 'Gratis' : formatIdr(pkg.priceIdr)}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {isFree
                            ? 'Akses dasar selamanya'
                            : pkg.durationDays === 0
                              ? 'Sekali bayar (Lifetime)'
                              : `Aktif selama ${pkg.durationDays} hari`}
                        </p>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">{pkg.tagline}</p>

                      <ul className="space-y-1.5 border-t border-[var(--border-color)] pt-3 text-[11.5px] text-[var(--text-primary)]">
                        {pkg.highlights.map((h, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--editorial-highlight)]" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-4 pt-2">
                      {isFree ? (
                        <Button size="sm" variant="outline" className="w-full" disabled>
                          {proInfo.hasProBadge ? 'Paket Dasar (Gratis)' : 'Paket Saat Ini (Free)'}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant={isPopular ? 'primary' : 'secondary'}
                          className="w-full"
                          onClick={() => setSelectedTier(pkg)}
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          <span>{proInfo.hasProBadge ? `Perpanjang ${pkg.name}` : `Pilih ${pkg.name}`}</span>
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Step 2: QRIS Payment & Proof Upload */
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setSelectedTier(null)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Kembali ke Daftar Paket
              </button>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {/* Left: QRIS Image & Transfer Amount */}
                <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-4 text-center">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--editorial-highlight)]">
                    Scan QRIS — {config.qrisMerchantName}
                  </p>
                  {config.qrisImageDataUrl ? (
                    <img
                      src={config.qrisImageDataUrl}
                      alt="QRIS Pembayaran Cozel Pro"
                      className="mx-auto max-h-72 w-auto rounded-xl border border-[var(--border-color)] bg-white p-2 shadow-2xs"
                    />
                  ) : (
                    <div className="flex h-52 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-xs text-[var(--text-muted)]">
                      <QrCode className="h-8 w-8 opacity-50" />
                      <p className="mt-2">Gambar QRIS belum diunggah oleh Admin.</p>
                    </div>
                  )}

                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3 text-left text-xs space-y-1">
                    <div className="flex justify-between text-[var(--text-secondary)]">
                      <span>Harga Paket ({selectedTier.name})</span>
                      <span>{formatIdr(selectedTier.priceIdr)}</span>
                    </div>
                    {config.useUniqueCode && uniqueCode > 0 ? (
                      <div className="flex justify-between text-[var(--text-secondary)]">
                        <span>Kode Unik Verifikasi</span>
                        <span>+ {formatIdr(uniqueCode)}</span>
                      </div>
                    ) : null}
                    <div className="flex justify-between border-t border-[var(--border-color)] pt-1.5 text-sm font-extrabold text-[var(--text-primary)]">
                      <span>Total Transfer</span>
                      <span>{formatIdr(totalAmount)}</span>
                    </div>
                  </div>

                  {config.paymentInstructions ? (
                    <p className="text-left text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {config.paymentInstructions}
                    </p>
                  ) : null}

                  {waDigits ? (
                    <a
                      href={`https://wa.me/${waDigits}?text=${encodeURIComponent(
                        `Halo Admin Cozel, saya ingin konfirmasi pembayaran ${selectedTier.name} sebesar ${formatIdr(totalAmount)} untuk akun ${userEmail || ''}.`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-500/15"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Konfirmasi via WhatsApp Admin
                    </a>
                  ) : null}
                </div>

                {/* Right: Upload Proof Form */}
                <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-xs">
                  <p className="font-bold text-[var(--text-primary)]">
                    Kirim Bukti Transfer untuk Verifikasi
                  </p>
                  {userEmail ? (
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Akun yang akan diaktifkan: <strong className="text-[var(--text-primary)]">{userEmail}</strong>
                    </p>
                  ) : null}

                  <label className="block space-y-1">
                    <span className="font-semibold text-[var(--text-secondary)]">
                      Nama Pengirim (sesuai e-wallet / rekening) *
                    </span>
                    <input
                      type="text"
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      placeholder="Contoh: Budi Santoso"
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
                    />
                  </label>

                  <div className="space-y-1.5">
                    <span className="block font-semibold text-[var(--text-secondary)]">
                      Screenshot Bukti Transfer QRIS *
                    </span>
                    <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-4 text-center hover:border-[var(--accent-color)]">
                      {uploadingProof ? (
                        <Loader2 className="h-5 w-5 animate-spin text-[var(--text-muted)]" />
                      ) : proofDataUrl ? (
                        <img
                          src={proofDataUrl}
                          alt="Preview bukti bayar"
                          className="max-h-40 rounded-lg object-contain"
                        />
                      ) : (
                        <>
                          <Upload className="h-5 w-5 text-[var(--text-muted)]" />
                          <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                            Klik untuk unggah gambar bukti transfer (PNG/JPG)
                          </span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleProofUpload(e)}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="font-semibold text-[var(--text-secondary)]">
                      Catatan (opsional)
                    </span>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Misal: Transfer dari BCA Mobile jam 20:15"
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
                    />
                  </label>

                  <Button
                    size="md"
                    className="w-full"
                    disabled={submitting || uploadingProof}
                    onClick={() => void handleSubmitPayment()}
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Crown className="h-4 w-4" />
                    )}
                    <span>{submitting ? 'Mengirim Bukti...' : 'Kirim Bukti Pembayaran'}</span>
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
