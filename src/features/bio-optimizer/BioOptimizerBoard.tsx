import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  FolderOpen,
  ImagePlus,
  Link2,
  Loader2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { SlidingPillTrack } from '@/components/common/SlidingPillTrack';
import type { BioOptimizationResult } from '@/types/bioOptimizer';
import { cn } from '@/utils/cn';

const PLATFORM_META = {
  instagram: { label: 'Instagram', accent: 'text-pink-700 bg-pink-500/10 border-pink-500/25' },
  tiktok: { label: 'TikTok', accent: 'text-slate-800 bg-slate-500/10 border-slate-500/25' },
  linkedin: { label: 'LinkedIn', accent: 'text-sky-700 bg-sky-500/10 border-sky-500/25' },
} as const;

export function BioOptimizerBoard({
  result,
  screenshotDataUrl,
  analyzing,
  isSaved = false,
  onUploadScreenshot,
  onApplyEffectiveBio,
  onPurgeScreenshot,
  onRequestFreshSuggestion,
  onSaveResult,
  onOpenSavedLibrary,
}: {
  result: BioOptimizationResult | null;
  screenshotDataUrl: string | null;
  analyzing: boolean;
  isSaved?: boolean;
  onUploadScreenshot: (file: File) => void;
  onApplyEffectiveBio: () => void;
  onPurgeScreenshot: () => void;
  onRequestFreshSuggestion: () => void;
  onSaveResult?: () => void;
  onOpenSavedLibrary?: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [viewMode, setViewMode] = useState<'before' | 'after'>('before');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      setViewMode('before');
      onUploadScreenshot(file);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      setViewMode('before');
      onUploadScreenshot(file);
    }
  };

  const handleSuggestEffectiveBio = () => {
    if (!result) return;
    if (!result.optimizedApplied) {
      onApplyEffectiveBio();
      onPurgeScreenshot();
      setViewMode('after');
    } else {
      setViewMode('after');
      onRequestFreshSuggestion();
    }
  };

  const whiteboardStyle = {
    backgroundImage: 'radial-gradient(circle, rgba(15, 23, 42, 0.13) 1px, transparent 1px)',
    backgroundSize: '18px 18px',
  };

  // Empty / Upload State
  if (!result && !analyzing) {
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        style={whiteboardStyle}
        className={cn(
          'flex flex-1 min-h-0 flex-col items-center justify-center rounded-2xl border bg-[var(--surface-secondary)]/55 p-6 text-center transition-colors',
          dragOver
            ? 'border-[var(--editorial-highlight)] ring-2 ring-[var(--editorial-highlight)]/25'
            : 'border-[var(--border-color)]'
        )}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={handleFileChange}
        />
        <div className="max-w-md rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-6 shadow-sm">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-color)]/10 text-[var(--accent-color)]">
            <ImagePlus className="h-6 w-6" />
          </div>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Bio Optimizer Whiteboard
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            Upload atau seret screenshot profil <strong>Instagram, TikTok, atau LinkedIn</strong> ke sini (atau lewat tombol <strong>+</strong> di chat). AI akan mengaudit nama, bio, dan efektivitas profilmu secara menyeluruh.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="cs-press mt-4 inline-flex items-center gap-2 rounded-full bg-[var(--accent-color)] px-4 py-2 text-xs font-bold text-[var(--accent-foreground)] shadow-xs hover:opacity-95 cursor-pointer"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>Upload Screenshot Profil</span>
          </button>
          <p className="mt-3 inline-flex items-center justify-center gap-1 text-[10.5px] text-[var(--text-muted)]">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>Screenshot asli otomatis dihapus setelah optimasi — tidak membebani database.</span>
          </p>
        </div>
      </div>
    );
  }

  // Analyzing Loading State
  if (analyzing && !result) {
    return (
      <div
        style={whiteboardStyle}
        className="flex flex-1 min-h-0 flex-col items-center justify-center rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-6 text-center"
      >
        <div className="max-w-sm rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-6 shadow-sm">
          {screenshotDataUrl ? (
            <img
              src={screenshotDataUrl}
              alt="Screenshot profil sedang dianalisis"
              className="mx-auto mb-3 h-36 w-auto rounded-2xl border border-[var(--border-color)] object-cover opacity-85"
            />
          ) : null}
          <div className="flex items-center justify-center gap-2 text-xs font-bold text-[var(--text-primary)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-color)]" />
            <span>AI sedang membaca &amp; mengaudit profilmu...</span>
          </div>
          <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
            Mengevaluasi SEO nama, kejelasan niche, struktur bio, dan daya konversi CTA.
          </p>
        </div>
      </div>
    );
  }

  if (!result) return null;

  const isAfter = viewMode === 'after';
  const activeProfile = isAfter ? result.after : result.before;
  const activeScore = isAfter ? result.afterScore : result.beforeScore;
  const scoreDelta = result.afterScore - result.beforeScore;
  const platformMeta = PLATFORM_META[result.platform];

  return (
    <div
      style={whiteboardStyle}
      className="@container cs-scroller flex-1 min-h-0 overflow-y-auto rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-3 sm:p-4"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={handleFileChange}
      />

      <div className="mx-auto flex max-w-[1040px] flex-col gap-3">
        {/* TOP CARD — Evaluation Summary & Before/After Toggle */}
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3.5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold',
                  platformMeta.accent
                )}
              >
                {platformMeta.label}
              </span>
              <span className="text-xs font-bold text-[var(--text-primary)]">
                Ringkasan Evaluasi Bio
              </span>
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold transition-colors',
                  isAfter
                    ? 'bg-emerald-500/15 text-emerald-800'
                    : 'bg-amber-500/15 text-amber-800'
                )}
              >
                <TrendingUp className="h-3 w-3" />
                <span>{activeScore}/100</span>
                {isAfter && scoreDelta > 0 ? <span>(+{scoreDelta})</span> : null}
              </span>
              <span
                title={result.readNotes || 'Tingkat ketepatan pembacaan teks profil oleh AI Vision'}
                className="inline-flex items-center gap-1 rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-sky-800"
              >
                <ShieldCheck className="h-3 w-3" />
                <span>Akurasi Baca {result.readAccuracyPercent}%</span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <SlidingPillTrack
                activeKey={viewMode}
                className="inline-flex items-center rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5 text-[11px]"
                pillClassName={cn(
                  'rounded-full shadow-2xs',
                  isAfter ? 'bg-emerald-600' : 'bg-[var(--surface-primary)]'
                )}
              >
                <button
                  type="button"
                  data-pill-active={viewMode === 'before' ? 'true' : undefined}
                  onClick={() => setViewMode('before')}
                  className={cn(
                    'relative z-10 rounded-full px-2.5 py-1 font-semibold transition-colors cursor-pointer',
                    viewMode === 'before' ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                  )}
                >
                  Sebelum ({result.beforeScore})
                </button>
                <button
                  type="button"
                  data-pill-active={viewMode === 'after' ? 'true' : undefined}
                  onClick={() => setViewMode('after')}
                  className={cn(
                    'relative z-10 rounded-full px-2.5 py-1 font-semibold transition-colors cursor-pointer',
                    viewMode === 'after' ? 'text-white' : 'text-[var(--text-muted)]'
                  )}
                >
                  Sesudah ({result.afterScore})
                </button>
              </SlidingPillTrack>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 text-[10.5px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                <ImagePlus className="h-3 w-3" />
                <span>Ganti Foto</span>
              </button>

              {onSaveResult ? (
                <button
                  type="button"
                  onClick={onSaveResult}
                  className={cn(
                    'cs-press inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[10.5px] font-semibold transition-colors cursor-pointer',
                    isSaved
                      ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-800 hover:bg-emerald-500/20'
                      : 'border-[var(--accent-color)]/35 bg-[var(--accent-color)] text-[var(--accent-foreground)] hover:opacity-90'
                  )}
                >
                  {isSaved ? <BookmarkCheck className="h-3 w-3" /> : <Bookmark className="h-3 w-3" />}
                  <span>{isSaved ? 'Tersimpan' : 'Simpan Hasil'}</span>
                </button>
              ) : null}

              {onOpenSavedLibrary ? (
                <button
                  type="button"
                  onClick={onOpenSavedLibrary}
                  title="Buka halaman Arsip Analisa Bio"
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 text-[10.5px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                >
                  <FolderOpen className="h-3 w-3" />
                  <span>Arsip Bio</span>
                </button>
              ) : null}
            </div>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
            {result.summary}
          </p>
        </div>

        {/* MIDDLE 3-COLUMN WHITEBOARD ROW: Container-responsive so Left/Center/Right adapt cleanly to card/pane width */}
        <div className="grid grid-cols-1 gap-3 @[760px]:grid-cols-[minmax(0,1fr)_minmax(240px,1.06fr)_minmax(0,1fr)] items-stretch">
          {/* LEFT CARD — Perbaikan Username, Name, Bio & CTA */}
          <div className="min-w-0 flex flex-col rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3.5 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Perbaikan Profil
              </h4>
              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                Siap Salin
              </span>
            </div>

            {(
              [
                {
                  key: 'username',
                  label: 'Username',
                  value: result.after.username,
                  note: result.improvements.usernameNote,
                },
                {
                  key: 'name',
                  label: 'Display Name (SEO)',
                  value: result.after.displayName,
                  note: result.improvements.nameNote,
                },
                {
                  key: 'bio',
                  label: 'Bio Baru',
                  value: result.after.bio,
                  note: result.improvements.bioNote,
                },
                {
                  key: 'cta',
                  label: 'CTA / Link',
                  value: result.after.ctaLink,
                  note: result.improvements.ctaNote,
                },
              ] as const
            ).map((field) => (
              <div
                key={field.key}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/45 p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                    {field.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(field.key, field.value)}
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-color)] hover:bg-[var(--surface-primary)] cursor-pointer"
                  >
                    {copiedField === field.key ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" />
                        <span className="text-emerald-700">Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Salin</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="mt-1 whitespace-pre-line text-xs font-semibold text-[var(--text-primary)]">
                  {field.value}
                </p>
                <p className="mt-1 text-[10.5px] leading-snug text-[var(--text-muted)]">
                  {field.note}
                </p>
              </div>
            ))}
          </div>

          {/* CENTER — Profile Screenshot (Before, full-width unclipped bio header) OR Live Optimized Profile Mockup (After) */}
          <div className="min-w-0 flex flex-col">
            <div
              className={cn(
                'flex h-full w-full flex-col rounded-[24px] border-2 bg-[var(--surface-primary)] p-3 shadow-md transition-all duration-300',
                isAfter
                  ? 'border-emerald-500/60 ring-4 ring-emerald-500/12'
                  : 'border-amber-500/45 ring-4 ring-amber-500/10'
              )}
            >
              {/* Status indicator bar */}
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold',
                    isAfter
                      ? 'bg-emerald-500/15 text-emerald-800'
                      : 'bg-amber-500/15 text-amber-800'
                  )}
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      isAfter ? 'bg-emerald-500' : 'bg-amber-500'
                    )}
                  />
                  <span>{isAfter ? 'Preview Bio Terbaru' : 'Area Bio Sebelumnya'}</span>
                </span>
                <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                  {platformMeta.label}
                </span>
              </div>

              {!isAfter && screenshotDataUrl ? (
                <div className="flex flex-1 flex-col justify-between gap-2.5">
                  <div className="w-full overflow-hidden rounded-2xl border border-[var(--border-color)] bg-black/95">
                    <img
                      src={screenshotDataUrl}
                      alt="Crop bagian bio profil sebelum optimasi"
                      className="block h-auto w-full object-contain"
                    />
                  </div>
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/65 p-2.5 text-left">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                        Terbaca dari Screenshot
                      </span>
                      <span className="font-mono text-[10px] font-bold text-sky-700">
                        {result.readAccuracyPercent}% akurat
                      </span>
                    </div>
                    <p className="mt-1 break-words text-[11px] font-bold text-[var(--text-primary)]">
                      {result.before.username} · {result.before.displayName}
                    </p>
                    <p className="mt-0.5 whitespace-pre-line break-words text-[10.5px] leading-snug text-[var(--text-secondary)]">
                      {result.before.bio}
                    </p>
                  </div>
                </div>
              ) : (
                /* Realistic Native Profile Preview Mockup (lightweight copy, zero image weight) */
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3.5 text-left">
                  <div className="flex items-center gap-3">
                    <div
                      className={cn(
                        'flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 text-base font-bold',
                        isAfter
                          ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-800'
                          : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                      )}
                    >
                      {(activeProfile.displayName || 'C').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                        {activeProfile.username}
                      </p>
                      {result.before.statsLabel ? (
                        <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                          {result.before.statsLabel}
                        </p>
                      ) : (
                        <div className="mt-1 flex items-center gap-3 text-[10px] text-[var(--text-muted)]">
                          <span><strong className="text-[var(--text-primary)]">Posts</strong></span>
                          <span><strong className="text-[var(--text-primary)]">Followers</strong></span>
                          <span><strong className="text-[var(--text-primary)]">Following</strong></span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 space-y-1">
                    <p
                      className={cn(
                        'text-xs font-bold leading-snug',
                        isAfter ? 'text-emerald-900' : 'text-[var(--text-primary)]'
                      )}
                    >
                      {activeProfile.displayName}
                    </p>
                    {activeProfile.category ? (
                      <p className="text-[10.5px] font-medium text-[var(--text-muted)]">
                        {activeProfile.category}
                      </p>
                    ) : null}
                    <p className="whitespace-pre-line pt-0.5 text-[11.5px] leading-relaxed text-[var(--text-primary)]">
                      {activeProfile.bio}
                    </p>
                    {activeProfile.ctaLink ? (
                      <p className="inline-flex items-center gap-1 pt-1 text-[11px] font-semibold text-sky-700">
                        <Link2 className="h-3 w-3 shrink-0" />
                        <span className="truncate">{activeProfile.ctaLink}</span>
                      </p>
                    ) : null}
                  </div>

                  <div className="mt-3.5 flex items-center gap-1.5">
                    <div className="flex-1 rounded-lg bg-[var(--accent-color)] py-1.5 text-center text-[11px] font-semibold text-[var(--accent-foreground)]">
                      Follow
                    </div>
                    <div className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] py-1.5 text-center text-[11px] font-semibold text-[var(--text-primary)]">
                      Message
                    </div>
                  </div>
                </div>
              )}

              {isAfter ? (
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      'full-bio',
                      `${result.after.displayName}\n${result.after.bio}\n${result.after.ctaLink}`
                    )
                  }
                  className="cs-press mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-500/20 cursor-pointer"
                >
                  {copiedField === 'full-bio' ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Bio Terbaru Disalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Salin Nama + Bio + Link Terbaru</span>
                    </>
                  )}
                </button>
              ) : null}

              {!screenshotDataUrl && result.optimizedApplied ? (
                <p className="mt-2 text-center text-[9.5px] text-[var(--text-muted)]">
                  Screenshot asli telah dihapus otomatis (hanya salinan ringan yang disimpan).
                </p>
              ) : null}
            </div>
          </div>

          {/* RIGHT STACKED CARDS — Efektivitas & Evaluasi Nama (Vertikal dari Atas ke Bawah, responsif mengikuti lebar card) */}
          <div className="min-w-0 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between px-0.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Efektivitas &amp; Evaluasi Nama
              </h4>
              <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                {isAfter ? 'Indikator Sesudah' : 'Indikator Sebelum'}
              </span>
            </div>

            {result.nameEvaluations.map((ev) => {
              const score = isAfter ? ev.afterScore : ev.beforeScore;
              const status = isAfter ? ev.afterStatus : ev.beforeStatus;
              const note = isAfter ? ev.afterNote : ev.beforeNote;
              const statusColor =
                status === 'strong'
                  ? 'bg-emerald-500/15 text-emerald-800 border-emerald-500/30'
                  : status === 'fair'
                    ? 'bg-amber-500/15 text-amber-800 border-amber-500/30'
                    : 'bg-rose-500/15 text-rose-800 border-rose-500/30';
              const barColor =
                status === 'strong'
                  ? 'bg-emerald-500'
                  : status === 'fair'
                    ? 'bg-amber-500'
                    : 'bg-rose-500';
              const statusLabel =
                status === 'strong' ? 'Kuat' : status === 'fair' ? 'Cukup' : 'Lemah';

              return (
                <div
                  key={ev.id}
                  className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3 shadow-xs transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      {ev.metric}
                    </span>
                    <span
                      className={cn(
                        'shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold',
                        statusColor
                      )}
                    >
                      {score}/100 · {statusLabel}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                    <div
                      className={cn('h-full rounded-full transition-all duration-500', barColor)}
                      style={{ width: `${score}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                    {note}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* BOTTOM CARD — Evaluasi yang Harus Dilakukan + Tombol "Sarankan Bio yang Efektif" */}
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                <AlertCircle className="h-4 w-4 text-amber-600" />
                <span>Bagian Evaluasi yang Harus Dilakukan</span>
              </h4>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                Prioritas perbaikan utama untuk meningkatkan rasio follow &amp; klik link profil.
              </p>
            </div>

            <button
              type="button"
              disabled={analyzing}
              onClick={handleSuggestEffectiveBio}
              className="cs-press inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-color)] px-4 py-2 text-xs font-bold text-[var(--accent-foreground)] shadow-sm transition hover:opacity-95 disabled:opacity-60 cursor-pointer"
            >
              {analyzing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>
                {analyzing
                  ? 'Menyusun variasi bio...'
                  : result.optimizedApplied
                    ? 'Sarankan Variasi Bio Efektif Lain'
                    : 'Sarankan Bio yang Efektif'}
              </span>
              {!analyzing ? <ArrowRight className="h-3.5 w-3.5" /> : null}
            </button>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {result.criticalEvaluations.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/45 p-3"
              >
                <p className="text-[11px] font-bold text-[var(--text-primary)]">{item.area}</p>
                <p className="mt-1 text-[10.5px] leading-snug text-rose-700/90">
                  Masalah: {item.issue}
                </p>
                <p className="mt-1 text-[10.5px] leading-snug text-emerald-800">
                  Solusi: {item.action}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
