import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { saveAs } from 'file-saver';
import {
  Archive,
  Bot,
  Copy,
  Download,
  GitBranch,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { exportIdeationTreeToCsv } from '@/services/ai/ideationEngine';
import {
  archiveIdeationBoard,
  deleteIdeationBoard,
  duplicateIdeationBoard,
  loadSavedIdeations,
  restoreIdeationBoard,
} from '@/services/ideation/ideationLibraryService';
import { createOrRefreshIdeationShareLink } from '@/services/ideation/ideationShareService';
import type { SavedIdeationRecord } from '@/services/storage/db';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useToastStore } from '@/stores/useToastStore';
import { formatRelativeDate } from '@/utils/time';

const VALUE_CHIP_PALETTE = [
  { bg: '#C4C3E3', border: '#9D9BC9', text: '#22203A' },
  { bg: '#CDD8A2', border: '#A3B565', text: '#222B10' },
  { bg: '#FCDD9D', border: '#E5BC69', text: '#3B220B' },
  { bg: '#FDF8E2', border: '#DFD6AF', text: '#2B281E' },
];

export default function IdeationLibraryPage() {
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.pushToast);
  const brands = useBrandsStore((s) => s.brands);
  const activeBrandId = useBrandsStore((s) => s.activeBrandId);
  const activeBrand = brands.find((b) => b.id === activeBrandId) || null;
  const authUid = useAuthStore((s) => s.user?.uid || '');

  const [boards, setBoards] = useState<SavedIdeationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [showAllWorkspaces, setShowAllWorkspaces] = useState(false);
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [search, setSearch] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const refreshBoards = useCallback(
    async (notify = false) => {
      if (notify) {
        setSyncing(true);
      } else {
        setLoading(true);
      }
      try {
        const list = await loadSavedIdeations(
          showAllWorkspaces ? undefined : (activeBrandId ?? null)
        );
        setBoards(list);
        if (notify) {
          pushToast({
            title:
              list.length > 0
                ? `${list.length} ideation berhasil disinkronkan`
                : 'Belum ada ideation ditemukan di cloud',
            description:
              list.length > 0
                ? showAllWorkspaces
                  ? 'Menampilkan semua ideation dari seluruh workspace.'
                  : 'Coba aktifkan "Semua Workspace" jika ideation ada di brand lain.'
                : 'Pastikan kamu login dengan akun yang sama saat membuat ideation.',
            variant: list.length > 0 ? 'success' : 'info',
          });
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [activeBrandId, authUid, showAllWorkspaces, pushToast]
  );

  useEffect(() => {
    void refreshBoards();
  }, [refreshBoards]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return boards
      .filter((b) => (tab === 'archived' ? b.status === 'archived' : b.status !== 'archived'))
      .filter((b) =>
        q
          ? b.title.toLowerCase().includes(q) ||
            b.mainNiche.toLowerCase().includes(q) ||
            b.brandObjective.toLowerCase().includes(q)
          : true
      );
  }, [boards, tab, search]);

  return (
    <div className="w-full space-y-5 px-2 py-4 sm:px-3">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--editorial-highlight)]">
            Workspace Library
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Saved Ideations
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Simpan bagan Content Ideation milikmu secara privat dan buka kembali di halaman Create untuk melanjutkan riset atau membuat script.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral" className="gap-1.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: activeBrand?.accentColor || 'var(--text-muted)' }}
            />
            {showAllWorkspaces
              ? 'Semua Workspace'
              : activeBrand
                ? `Workspace: ${activeBrand.name}`
                : 'Personal Workspace'}
          </Badge>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refreshBoards(true)}
            disabled={syncing || loading}
            title="Sinkronkan ulang & pulihkan riwayat ideation dari cloud"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Pulihkan / Sinkron
          </Button>
          <Button onClick={() => navigate('/create?mode=ideation')}>
            <Plus className="h-4 w-4" />
            New Ideation
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1 text-xs">
            {(['active', 'archived'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-full px-3.5 py-1 font-medium capitalize cursor-pointer ${
                  tab === t
                    ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowAllWorkspaces((prev) => !prev)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
              showAllWorkspaces
                ? 'border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Semua Workspace
          </button>
        </div>

        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari niche atau judul ideation..."
            className="w-full rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)]"
          />
        </div>
      </div>

      {loading && boards.length === 0 ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-56 animate-pulse rounded-3xl border border-[var(--border-color)] bg-[var(--surface-secondary)]"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<GitBranch className="h-6 w-6" />}
          title={tab === 'archived' ? 'Belum ada ideation di arsip' : 'Belum ada ideation tersimpan'}
          description={
            !showAllWorkspaces && tab === 'active'
              ? 'Buat peta Content Ideation di halaman Create lalu otomatis tersimpan di sini. Jika ideation lamamu belum terlihat, klik "Pulihkan / Sinkron" atau aktifkan "Semua Workspace".'
              : 'Buat peta Content Ideation di halaman Create agar otomatis tersimpan di library pribadimu.'
          }
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              {!showAllWorkspaces && tab === 'active' && (
                <>
                  <Button variant="outline" onClick={() => setShowAllWorkspaces(true)}>
                    Semua Workspace
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void refreshBoards(true)}
                    disabled={syncing}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    Pulihkan / Sinkron
                  </Button>
                </>
              )}
              <Button onClick={() => navigate('/create?mode=ideation')}>
                Buat Ideation Pertama
              </Button>
            </div>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const pillarCount = item.tree.values.reduce((sum, v) => sum + v.pillars.length, 0);
            return (
              <article
                key={item.id}
                className="cs-card-lift group flex flex-col justify-between overflow-hidden rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] hover:shadow-md"
              >
                <button
                  type="button"
                  onClick={() => navigate(`/create?ideationId=${encodeURIComponent(item.id)}`)}
                  className="flex flex-col gap-3 border-b border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-4 text-left cursor-pointer"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span
                      style={{ backgroundColor: '#FDF8E2', borderColor: '#DFD6AF', color: '#504E76' }}
                      className="rounded-lg border px-2 py-0.5 font-mono text-[10px] font-semibold"
                    >
                      {item.tree.planId}
                    </span>
                    <Badge tone="accent">{item.totalIdeas} ide</Badge>
                  </div>

                  <div className="space-y-1">
                    <h2 className="line-clamp-2 text-sm font-bold text-[var(--text-primary)] group-hover:text-[var(--editorial-highlight)]">
                      {item.title}
                    </h2>
                    <p className="line-clamp-1 text-[11px] text-[var(--text-secondary)]">
                      Objective: {item.brandObjective || '-'}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {item.tree.values.map((val, idx) => {
                      const chip = VALUE_CHIP_PALETTE[idx % VALUE_CHIP_PALETTE.length];
                      return (
                        <span
                          key={val.id}
                          style={{
                            backgroundColor: chip.bg,
                            borderColor: chip.border,
                            color: chip.text,
                          }}
                          className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                        >
                          {val.name} {val.percentage}%
                        </span>
                      );
                    })}
                  </div>
                </button>

                <div className="flex flex-col gap-3 p-4">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span>
                      {pillarCount} pillar • {item.scriptedIdeas}/{item.totalIdeas} scripted
                    </span>
                    <span>{formatRelativeDate(item.updatedAt)}</span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="xs"
                        onClick={() => navigate(`/create?ideationId=${encodeURIComponent(item.id)}`)}
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        title="Kirim ide ini ke Carousel Agent untuk dipecah jadi banyak carousel"
                        onClick={() => {
                          const pillarNames = item.tree.values
                            .flatMap((v) => v.pillars.map((p) => p.name))
                            .filter(Boolean)
                            .slice(0, 3)
                            .join(', ');
                          const sampleIdeas = item.tree.values
                            .flatMap((v) =>
                              v.pillars.flatMap((p) =>
                              p.generics.flatMap((g) => g.specificIdeas.map((idea) => idea.title))
                              )
                            )
                            .filter(Boolean)
                            .slice(0, 8)
                            .map((t, idx) => `${idx + 1}. ${t}`)
                            .join('\n');
                          navigate('/autopilot', {
                            state: {
                              fromIdeation: {
                                topic: item.title,
                                pillar: pillarNames,
                                objective: item.brandObjective || '',
                                referenceText: sampleIdeas,
                              },
                            },
                          });
                        }}
                      >
                        <Bot className="h-3 w-3" />
                        Carousel Agent
                      </Button>
                    </div>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        aria-label={`Bagikan Link Publik ${item.title}`}
                        title="Buat & Salin Link Preview Publik (View-Only)"
                        onClick={() =>
                          void createOrRefreshIdeationShareLink(item.tree, {
                            brandId: item.brandId ?? activeBrandId,
                            brandName: activeBrand?.name,
                          }).then(async (res) => {
                            try {
                              await navigator.clipboard?.writeText(res.shareUrl);
                            } catch {
                              // ignore
                            }
                            pushToast({
                              title: res.cloudSynced
                                ? 'Link Preview Publik Ideation disalin'
                                : 'Link Preview Lokal dibuat',
                              description: res.shareUrl,
                              variant: res.cloudSynced ? 'success' : 'warning',
                            });
                          })
                        }
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Export CSV ${item.title}`}
                        title="Export CSV"
                        onClick={() => {
                          const csv = exportIdeationTreeToCsv(item.tree);
                          saveAs(
                            new Blob([csv], { type: 'text/csv;charset=utf-8' }),
                            `${item.tree.planId.toLowerCase()}-ideas.csv`
                          );
                          pushToast({
                            title: `${item.totalIdeas} ide diekspor ke CSV`,
                            variant: 'success',
                          });
                        }}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Duplicate ${item.title}`}
                        title="Duplikasi"
                        onClick={() =>
                          void duplicateIdeationBoard(item.id).then(async () => {
                            await refreshBoards();
                            pushToast({ title: 'Ideation diduplikasi', variant: 'success' });
                          })
                        }
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      {item.status === 'archived' ? (
                        <button
                          type="button"
                          aria-label={`Restore ${item.title}`}
                          title="Pulihkan"
                          onClick={() =>
                            void restoreIdeationBoard(item.id).then(async () => {
                              await refreshBoards();
                              pushToast({ title: 'Ideation dipulihkan', variant: 'info' });
                            })
                          }
                          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Archive ${item.title}`}
                          title="Arsipkan"
                          onClick={() =>
                            void archiveIdeationBoard(item.id).then(async () => {
                              await refreshBoards();
                              pushToast({ title: 'Ideation diarsipkan', variant: 'info' });
                            })
                          }
                          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Delete ${item.title}`}
                        title="Hapus"
                        onClick={() => setDeleteId(item.id)}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--danger-color)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Hapus ideation permanen?"
        description="Bagan Content Ideation dan cabang turunannya akan dihapus dari library pribadimu."
        confirmLabel="Hapus Ideation"
        destructive
        onCancel={() => setDeleteId(null)}
        onConfirm={async () => {
          if (deleteId) {
            await deleteIdeationBoard(deleteId);
            await refreshBoards();
            pushToast({ title: 'Ideation dihapus', variant: 'info' });
          }
          setDeleteId(null);
        }}
      />
    </div>
  );
}
