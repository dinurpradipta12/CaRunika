import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookmarkCheck,
  Check,
  Copy,
  ExternalLink,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import {
  deleteSavedBioAnalysis,
  listSavedBioAnalyses,
  type SavedBioAnalysisRecord,
} from '@/services/bio/bioLibraryService';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useToastStore } from '@/stores/useToastStore';
import type { BioPlatform } from '@/types/bioOptimizer';
import { cn } from '@/utils/cn';

const PLATFORM_BADGE: Record<BioPlatform, { label: string; className: string }> = {
  instagram: { label: 'Instagram', className: 'border-pink-500/25 bg-pink-500/10 text-pink-700' },
  tiktok: { label: 'TikTok', className: 'border-slate-500/25 bg-slate-500/10 text-slate-800' },
  linkedin: { label: 'LinkedIn', className: 'border-sky-500/25 bg-sky-500/10 text-sky-700' },
};

export default function BioLibraryPage() {
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.pushToast);
  const isFree = useMonetizationStore((s) => s.isFreeRestricted());
  const [records, setRecords] = useState<SavedBioAnalysisRecord[]>(() => listSavedBioAnalyses());
  const [query, setQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<'all' | BioPlatform>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((rec) => {
      if (platformFilter !== 'all' && rec.platform !== platformFilter) return false;
      if (!q) return true;
      return (
        rec.username.toLowerCase().includes(q) ||
        rec.title.toLowerCase().includes(q) ||
        rec.result.summary.toLowerCase().includes(q) ||
        rec.result.after.bio.toLowerCase().includes(q)
      );
    });
  }, [records, query, platformFilter]);

  const handleCopyAfterBio = async (rec: SavedBioAnalysisRecord) => {
    const text = `${rec.result.after.displayName}\n${rec.result.after.bio}\n${rec.result.after.ctaLink}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(rec.id);
      pushToast({ title: 'Bio terbaru disalin', variant: 'success' });
      window.setTimeout(() => setCopiedId((prev) => (prev === rec.id ? null : prev)), 1800);
    } catch {
      pushToast({ title: 'Gagal menyalin ke clipboard', variant: 'error' });
    }
  };

  const handleDelete = (rec: SavedBioAnalysisRecord) => {
    deleteSavedBioAnalysis(rec.id);
    setRecords(listSavedBioAnalyses());
    pushToast({ title: 'Analisa bio dihapus', description: rec.username, variant: 'info' });
  };

  const handleStartNew = () => {
    if (!useMonetizationStore.getState().guardProFeature('bio_optimizer')) return;
    navigate('/?view=bio');
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
              Arsip Analisa Bio
            </h1>
            <Badge tone="accent">{records.length} tersimpan</Badge>
            {isFree ? <Badge tone="warning">Pro 🔒</Badge> : null}
          </div>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Hanya salinan ringan hasil evaluasi &amp; bio terbaru yang disimpan (tanpa gambar screenshot mentah).
          </p>
        </div>

        <Button onClick={handleStartNew} className="gap-1.5">
          <Sparkles className="h-4 w-4" />
          <span>Analisa Bio Baru</span>
        </Button>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari @username, nama, atau isi bio..."
            className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-color)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', 'Semua'],
              ['instagram', 'Instagram'],
              ['tiktok', 'TikTok'],
              ['linkedin', 'LinkedIn'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPlatformFilter(key)}
              className={cn(
                'rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer',
                platformFilter === key
                  ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                  : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)] p-10 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-color)]/10 text-[var(--accent-color)]">
            <BookmarkCheck className="h-6 w-6" />
          </div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            {records.length === 0 ? 'Belum ada analisa bio yang disimpan' : 'Tidak ada hasil yang cocok'}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[var(--text-muted)]">
            {records.length === 0
              ? 'Upload screenshot profil IG, TikTok, atau LinkedIn di Bio Optimizer lalu klik "Simpan Hasil" untuk menyimpannya ke halaman ini.'
              : 'Coba ubah kata kunci pencarian atau filter platform.'}
          </p>
          {records.length === 0 ? (
            <Button onClick={handleStartNew} className="mt-4 gap-1.5">
              <Sparkles className="h-4 w-4" />
              <span>Buka Bio Optimizer</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((rec) => {
            const pMeta = PLATFORM_BADGE[rec.platform];
            const delta = rec.afterScore - rec.beforeScore;
            return (
              <div
                key={rec.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 shadow-xs transition-shadow hover:shadow-md"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={cn(
                        'rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold',
                        pMeta.className
                      )}
                    >
                      {pMeta.label}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 font-mono text-[10.5px] font-bold text-emerald-800">
                        <TrendingUp className="h-3 w-3" />
                        {rec.beforeScore} → {rec.afterScore}
                        {delta > 0 ? ` (+${delta})` : ''}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-800">
                        <ShieldCheck className="h-3 w-3" />
                        {rec.readAccuracyPercent}%
                      </span>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-bold text-[var(--text-primary)]">{rec.username}</p>
                    <p className="text-[11px] font-semibold text-emerald-800">
                      {rec.result.after.displayName}
                    </p>
                  </div>

                  <p className="line-clamp-3 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                    {rec.result.summary}
                  </p>

                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                      Bio Rekomendasi
                    </p>
                    <p className="mt-1 whitespace-pre-line text-[11px] leading-snug text-[var(--text-primary)]">
                      {rec.result.after.bio}
                    </p>
                    {rec.result.after.ctaLink ? (
                      <p className="mt-1 truncate text-[10.5px] font-semibold text-sky-700">
                        {rec.result.after.ctaLink}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3">
                  <span className="text-[10px] text-[var(--text-muted)]">
                    {new Date(rec.updatedAt).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyAfterBio(rec)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
                    >
                      {copiedId === rec.id ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          <span>Disalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Salin</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => navigate(`/?view=bio&bioId=${encodeURIComponent(rec.id)}`)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-color)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-foreground)] hover:opacity-90 cursor-pointer"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>Buka</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(rec)}
                      aria-label="Hapus analisa bio"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-color)] text-[var(--text-muted)] hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
