import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  Copy,
  Download,
  Layers,
  Paintbrush,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { executeExport } from '@/services/export/exportEngine';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import { generateProjectThumbnail } from '@/utils/thumbnail';
import { formatRelativeDate } from '@/utils/time';

export default function DecksPage() {
  const navigate = useNavigate();
  const projects = useProjectsStore((s) => s.projects);
  const duplicateProject = useProjectsStore((s) => s.duplicateProject);
  const archiveProject = useProjectsStore((s) => s.archiveProject);
  const restoreProject = useProjectsStore((s) => s.restoreProject);
  const deleteProject = useProjectsStore((s) => s.deleteProject);
  const pushToast = useToastStore((s) => s.pushToast);

  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [search, setSearch] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return projects
      .filter((p) => (tab === 'archived' ? p.status === 'archived' : p.status !== 'archived'))
      .filter((p) => (search.trim() ? p.title.toLowerCase().includes(search.toLowerCase()) : true));
  }, [projects, tab, search]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--editorial-highlight)]">
            Workspace Library
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">Your Decks</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Buka deck untuk review &amp; 1-klik export, atau masuk ke canvas editor jika butuh penyesuaian detail.
          </p>
        </div>

        <Button onClick={() => navigate('/')}>
          <Plus className="h-4 w-4" />
          New Carousel
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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

        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul deck..."
            className="w-full rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-6 w-6" />}
          title={tab === 'archived' ? 'Belum ada deck di arsip' : 'Belum ada deck tersimpan'}
          description="Tempel script CSV dari AI atau buat carousel dari ide di halaman Create."
          action={<Button onClick={() => navigate('/')}>Buat Carousel Pertama</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((deck) => {
            const thumb = deck.thumbnailDataUrl || generateProjectThumbnail(deck);
            return (
              <article
                key={deck.id}
                className="group flex flex-col overflow-hidden rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] transition-shadow hover:shadow-md"
              >
                <button
                  type="button"
                  onClick={() => navigate(`/deck/${deck.id}`)}
                  className="aspect-[4/3] w-full overflow-hidden bg-[var(--surface-secondary)] p-4 flex items-center justify-center cursor-pointer"
                >
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={deck.title}
                      className="max-h-full rounded-xl border border-[var(--border-color)] shadow-xs transition-transform group-hover:scale-[1.02]"
                    />
                  ) : null}
                </button>

                <div className="flex flex-1 flex-col justify-between space-y-3 border-t border-[var(--border-color)] p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {deck.title}
                      </h2>
                      <Badge tone="neutral">{deck.aspectRatio}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {deck.slides.length} slides • {deck.platform} • {formatRelativeDate(deck.updatedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                    <div className="flex items-center gap-1.5">
                      <Button size="xs" onClick={() => navigate(`/deck/${deck.id}`)}>
                        Open Deck
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => navigate(`/editor/${deck.id}`)}
                      >
                        <Paintbrush className="h-3 w-3" />
                        Edit Canvas
                      </Button>
                    </div>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        aria-label={`Export ZIP ${deck.title}`}
                        title="Download ZIP"
                        onClick={() =>
                          void executeExport({
                            project: deck,
                            slideIndices: deck.slides.map((_, i) => i),
                            format: 'zip',
                            targetWidth: deck.width,
                            targetHeight: deck.height,
                            jpgQuality: 0.92,
                            zipImageFormat: 'png',
                            includeProjectJsonInZip: true,
                            filenamePrefix: deck.title,
                          }).then(() =>
                            pushToast({ title: `Exported ${deck.title}.zip`, variant: 'success' })
                          )
                        }
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Duplicate ${deck.title}`}
                        onClick={() =>
                          void duplicateProject(deck.id).then(() =>
                            pushToast({ title: 'Deck diduplikasi', variant: 'success' })
                          )
                        }
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      {deck.status === 'archived' ? (
                        <button
                          type="button"
                          aria-label={`Restore ${deck.title}`}
                          onClick={() =>
                            void restoreProject(deck.id).then(() =>
                              pushToast({ title: 'Deck dipulihkan', variant: 'info' })
                            )
                          }
                          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Archive ${deck.title}`}
                          onClick={() =>
                            void archiveProject(deck.id).then(() =>
                              pushToast({ title: 'Deck diarsipkan', variant: 'info' })
                            )
                          }
                          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Delete ${deck.title}`}
                        onClick={() => setDeleteId(deck.id)}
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
        title="Hapus deck permanen?"
        description="Deck beserta riwayat versinya akan dihapus dari penyimpanan lokal."
        confirmLabel="Hapus Deck"
        destructive
        onCancel={() => setDeleteId(null)}
        onConfirm={async () => {
          if (deleteId) {
            await deleteProject(deleteId);
            pushToast({ title: 'Deck dihapus', variant: 'info' });
          }
          setDeleteId(null);
        }}
      />
    </div>
  );
}
