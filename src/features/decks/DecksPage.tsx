import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  Check,
  Copy,
  Download,
  FileEdit,
  FolderInput,
  Link2,
  Paintbrush,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  InstagramIcon,
  LinkedInIcon,
  ThreadsIcon,
} from '@/components/common/PlatformIcons';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { ModalDialog } from '@/components/modals/ModalDialog';
import { ClientReviewShareModal } from '@/features/pipeline/ClientReviewShareModal';
import { matchesActiveBrandScope } from '@/services/brands/brandVoiceService';
import { executeExport } from '@/services/export/exportEngine';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { Project } from '@/types/project';
import {
  classifyDeckChannel,
  formatAllThreadsForCopy,
  payloadToLinkedInText,
  payloadToThreadsPosts,
  projectToCanonicalPayload,
} from '@/utils/socialTextFormatter';
import { generateProjectThumbnail } from '@/utils/thumbnail';
import { formatRelativeDate } from '@/utils/time';

export default function DecksPage() {
  const navigate = useNavigate();
  const projects = useProjectsStore((s) => s.projects);
  const brands = useBrandsStore((s) => s.brands);
  const activeBrandId = useBrandsStore((s) => s.activeBrandId);
  const duplicateProject = useProjectsStore((s) => s.duplicateProject);
  const archiveProject = useProjectsStore((s) => s.archiveProject);
  const restoreProject = useProjectsStore((s) => s.restoreProject);
  const deleteProject = useProjectsStore((s) => s.deleteProject);
  const moveProjectToBrand = useProjectsStore((s) => s.moveProjectToBrand);
  const pushToast = useToastStore((s) => s.pushToast);

  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [search, setSearch] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [copiedDeckId, setCopiedDeckId] = useState<string | null>(null);
  const [reviewProject, setReviewProject] = useState<Project | null>(null);
  const [moveTargetDeck, setMoveTargetDeck] = useState<Project | null>(null);

  const activeBrand = brands.find((b) => b.id === activeBrandId) || null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects
      .filter((p) => (tab === 'archived' ? p.status === 'archived' : p.status !== 'archived'))
      .filter((p) => matchesActiveBrandScope(p.brandId, activeBrandId))
      .filter((p) => (q ? p.title.toLowerCase().includes(q) : true));
  }, [projects, tab, search, activeBrandId]);

  const { carouselDecks, threadsDecks, linkedinDecks } = useMemo(() => {
    const carousel: Project[] = [];
    const threads: Project[] = [];
    const linkedin: Project[] = [];

    for (const item of filtered) {
      const channel = classifyDeckChannel(item.platform);
      if (channel === 'threads') threads.push(item);
      else if (channel === 'linkedin') linkedin.push(item);
      else carousel.push(item);
    }

    return {
      carouselDecks: carousel,
      threadsDecks: threads,
      linkedinDecks: linkedin,
    };
  }, [filtered]);

  const handleCopySocialDeck = async (deck: Project, channel: 'threads' | 'linkedin') => {
    const canonical = projectToCanonicalPayload(deck);
    const text =
      channel === 'threads'
        ? formatAllThreadsForCopy(payloadToThreadsPosts(canonical), true)
        : payloadToLinkedInText(canonical).fullText;
    if (!text.trim()) return;

    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // ignore clipboard errors
    }
    setCopiedDeckId(deck.id);
    pushToast({
      title: channel === 'threads' ? 'Konten Threads disalin' : 'Post LinkedIn disalin',
      description: deck.title,
      variant: 'success',
    });
    window.setTimeout(() => {
      setCopiedDeckId((curr) => (curr === deck.id ? null : curr));
    }, 1800);
  };

  const renderSharedIconActions = (deck: Project) => (
    <>
      <button
        type="button"
        aria-label={`Pindahkan ${deck.title} ke Brand`}
        title="Pindahkan ke Brand / Personal"
        onClick={() => setMoveTargetDeck(deck)}
        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        <FolderInput className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        aria-label={`Bagikan link review ${deck.title}`}
        title="Bagikan Link Review Klien"
        onClick={() => setReviewProject(deck)}
        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--editorial-highlight)] cursor-pointer"
      >
        <Link2 className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        aria-label={`Duplicate ${deck.title}`}
        title="Duplikasi"
        onClick={() =>
          void duplicateProject(deck.id).then(() =>
            pushToast({ title: 'Konten diduplikasi', variant: 'success' })
          )
        }
        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        <Copy className="h-3.5 w-3.5" />
      </button>
      {deck.status === 'archived' ? (
        <button
          type="button"
          aria-label={`Restore ${deck.title}`}
          title="Pulihkan dari arsip"
          onClick={() =>
            void restoreProject(deck.id).then(() =>
              pushToast({ title: 'Konten dipulihkan', variant: 'info' })
            )
          }
          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      ) : (
        <button
          type="button"
          aria-label={`Archive ${deck.title}`}
          title="Arsipkan"
          onClick={() =>
            void archiveProject(deck.id).then(() =>
              pushToast({ title: 'Konten diarsipkan', variant: 'info' })
            )
          }
          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <Archive className="h-3.5 w-3.5" />
        </button>
      )}
      <button
        type="button"
        aria-label={`Delete ${deck.title}`}
        title="Hapus permanen"
        onClick={() => setDeleteId(deck.id)}
        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--danger-color)] cursor-pointer"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </>
  );

  return (
    <div className="w-full space-y-4 px-2 py-3 sm:px-3">
      {/* Compact Header & Filter Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[var(--editorial-highlight)]">
            Workspace Library
          </p>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            Your Decks
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Kelola hasil Carousel visual (Canvas Editor) serta konten Threads &amp; LinkedIn (Text Editor) dalam satu tempat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral" className="gap-1.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: activeBrand?.accentColor || 'var(--text-muted)' }}
            />
            {activeBrand ? `Workspace: ${activeBrand.name}` : 'Personal Workspace'}
          </Badge>
          <div className="inline-flex rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5 text-xs">
            {(['active', 'archived'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-full px-3 py-1 font-medium capitalize cursor-pointer ${
                  tab === t
                    ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="relative w-52 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari judul konten..."
              className="w-full rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)]"
            />
          </div>

          <Button size="sm" onClick={() => navigate('/')}>
            <Plus className="h-3.5 w-3.5" />
            New Content
          </Button>
        </div>
      </div>

      {/* 3-Column Board (Carousel [4-col inner grid] | Threads | LinkedIn) */}
      <div className="grid grid-cols-1 items-start gap-2.5 lg:grid-cols-12">
        {/* KOLOM 1: CAROUSEL (50% lebar, isi 4 kolom) */}
        <section
          aria-label="Kolom Carousel"
          className="flex flex-col gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/45 p-2 lg:col-span-6"
        >
          <div className="flex items-center justify-between gap-2 px-1 py-0.5">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)]">
                <InstagramIcon className="h-3.5 w-3.5" />
              </div>
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                  Carousel
                </h2>
                <p className="text-[10.5px] text-[var(--text-muted)]">
                  Visual slides • Canvas Editor
                </p>
              </div>
            </div>
            <Badge tone="neutral">{carouselDecks.length}</Badge>
          </div>

          {carouselDecks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)]/70 p-5 text-center text-xs text-[var(--text-muted)]">
              <p className="font-medium text-[var(--text-primary)]">
                {tab === 'archived' ? 'Tidak ada arsip Carousel' : 'Belum ada deck Carousel'}
              </p>
              <p className="mt-1 text-[11px]">
                Buat slide visual dari chat AI atau tempel CSV di halaman Create.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {carouselDecks.map((deck) => {
                const thumb = deck.thumbnailDataUrl || generateProjectThumbnail(deck);
                return (
                  <article
                    key={deck.id}
                    className="group flex flex-col overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] transition-shadow hover:shadow-md"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/deck/${deck.id}`)}
                      className="flex h-28 w-full items-center justify-center overflow-hidden bg-[var(--surface-secondary)] p-1.5 cursor-pointer"
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={deck.title}
                          className="max-h-full rounded-lg border border-[var(--border-color)] shadow-xs transition-transform group-hover:scale-[1.03]"
                        />
                      ) : null}
                    </button>

                    <div className="flex flex-1 flex-col justify-between space-y-1.5 border-t border-[var(--border-color)] p-2">
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <h3 className="truncate text-[11.5px] font-semibold text-[var(--text-primary)]">
                            {deck.title}
                          </h3>
                          <span className="shrink-0 rounded bg-[var(--surface-secondary)] px-1 py-0.5 text-[9.5px] font-medium text-[var(--text-muted)]">
                            {deck.aspectRatio}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[10px] text-[var(--text-muted)]">
                          {deck.slides.length}s • {formatRelativeDate(deck.updatedAt)}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <div className="grid grid-cols-2 gap-1">
                          <Button
                            size="xs"
                            className="w-full justify-center px-1.5 py-1 text-[10.5px]"
                            onClick={() => navigate(`/deck/${deck.id}`)}
                          >
                            Open
                          </Button>
                          <Button
                            size="xs"
                            variant="outline"
                            className="w-full justify-center px-1.5 py-1 text-[10.5px]"
                            onClick={() => navigate(`/editor/${deck.id}`)}
                          >
                            <Paintbrush className="h-2.5 w-2.5" />
                            Edit
                          </Button>
                        </div>

                        <div className="flex items-center justify-between border-t border-[var(--border-color)]/50 pt-1">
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
                            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            <Download className="h-3 w-3" />
                          </button>
                          {renderSharedIconActions(deck)}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* KOLOM 2: THREADS (25% lebar) */}
        <section
          aria-label="Kolom Threads"
          className="flex flex-col gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/45 p-2 lg:col-span-3"
        >
          <div className="flex items-center justify-between gap-2 px-1 py-0.5">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)]">
                <ThreadsIcon className="h-3.5 w-3.5" />
              </div>
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                  Threads
                </h2>
                <p className="text-[10.5px] text-[var(--text-muted)]">
                  Teks bercabang • Text Editor
                </p>
              </div>
            </div>
            <Badge tone="neutral">{threadsDecks.length}</Badge>
          </div>

          {threadsDecks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)]/70 p-5 text-center text-xs text-[var(--text-muted)]">
              <p className="font-medium text-[var(--text-primary)]">
                {tab === 'archived' ? 'Tidak ada arsip Threads' : 'Belum ada konten Threads'}
              </p>
              <p className="mt-1 text-[11px]">
                Klik &ldquo;Generate ke Threads&rdquo; di Create Hub atau pilih platform Threads — hasilnya otomatis masuk ke sini.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {threadsDecks.map((deck) => {
                const posts = payloadToThreadsPosts(projectToCanonicalPayload(deck));
                const firstSnippet = posts[0]?.text || '';
                const isCopied = copiedDeckId === deck.id;
                return (
                  <article
                    key={deck.id}
                    className="flex flex-col justify-between space-y-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2.5 transition-shadow hover:shadow-md"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <h3 className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {deck.title}
                        </h3>
                        <Badge tone="accent">{posts.length} cabang</Badge>
                      </div>

                      <div className="rounded-lg border border-[var(--border-color)]/70 bg-[var(--app-background)] p-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        <p className="line-clamp-3 whitespace-pre-wrap">{firstSnippet}</p>
                      </div>

                      <p className="text-[10.5px] text-[var(--text-muted)]">
                        Threads • {formatRelativeDate(deck.updatedAt)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1 border-t border-[var(--border-color)]/60 pt-2">
                      <div className="flex items-center gap-1">
                        <Button
                          size="xs"
                          variant="primary"
                          onClick={() => navigate(`/text-editor/${deck.id}`)}
                        >
                          <FileEdit className="h-3 w-3" />
                          Edit Teks
                        </Button>
                        <Button
                          size="xs"
                          variant={isCopied ? 'secondary' : 'outline'}
                          onClick={() => void handleCopySocialDeck(deck, 'threads')}
                        >
                          {isCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                          {isCopied ? 'Tersalin' : 'Salin'}
                        </Button>
                      </div>

                      <div className="flex items-center gap-0.5">
                        {renderSharedIconActions(deck)}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* KOLOM 3: LINKEDIN (25% lebar) */}
        <section
          aria-label="Kolom LinkedIn"
          className="flex flex-col gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/45 p-2 lg:col-span-3"
        >
          <div className="flex items-center justify-between gap-2 px-1 py-0.5">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)]">
                <LinkedInIcon className="h-3.5 w-3.5" />
              </div>
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                  LinkedIn
                </h2>
                <p className="text-[10.5px] text-[var(--text-muted)]">
                  Post perspektif • Text Editor
                </p>
              </div>
            </div>
            <Badge tone="neutral">{linkedinDecks.length}</Badge>
          </div>

          {linkedinDecks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)]/70 p-5 text-center text-xs text-[var(--text-muted)]">
              <p className="font-medium text-[var(--text-primary)]">
                {tab === 'archived' ? 'Tidak ada arsip LinkedIn' : 'Belum ada konten LinkedIn'}
              </p>
              <p className="mt-1 text-[11px]">
                Klik &ldquo;Generate ke LinkedIn&rdquo; di Create Hub atau pilih platform LinkedIn — hasilnya otomatis masuk ke sini.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {linkedinDecks.map((deck) => {
                const summary = payloadToLinkedInText(projectToCanonicalPayload(deck));
                const isCopied = copiedDeckId === deck.id;
                return (
                  <article
                    key={deck.id}
                    className="flex flex-col justify-between space-y-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2.5 transition-shadow hover:shadow-md"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <h3 className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {deck.title}
                        </h3>
                        <Badge tone="neutral">{summary.wordCount} kata</Badge>
                      </div>

                      <div className="rounded-xl border border-[var(--border-color)]/70 bg-[var(--app-background)] p-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        <p className="line-clamp-3 whitespace-pre-wrap">{summary.fullText}</p>
                      </div>

                      <p className="text-[10.5px] text-[var(--text-muted)]">
                        LinkedIn • {summary.charCount}/3.000 kar • {formatRelativeDate(deck.updatedAt)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1 border-t border-[var(--border-color)]/60 pt-2">
                      <div className="flex items-center gap-1">
                        <Button
                          size="xs"
                          variant="primary"
                          onClick={() => navigate(`/text-editor/${deck.id}`)}
                        >
                          <FileEdit className="h-3 w-3" />
                          Edit Teks
                        </Button>
                        <Button
                          size="xs"
                          variant={isCopied ? 'secondary' : 'outline'}
                          onClick={() => void handleCopySocialDeck(deck, 'linkedin')}
                        >
                          {isCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                          {isCopied ? 'Tersalin' : 'Salin'}
                        </Button>
                      </div>

                      <div className="flex items-center gap-0.5">
                        {renderSharedIconActions(deck)}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Hapus konten permanen?"
        description="Konten beserta riwayat versinya akan dihapus dari penyimpanan lokal."
        confirmLabel="Hapus Permanen"
        destructive
        onCancel={() => setDeleteId(null)}
        onConfirm={async () => {
          if (deleteId) {
            await deleteProject(deleteId);
            pushToast({ title: 'Konten dihapus', variant: 'info' });
          }
          setDeleteId(null);
        }}
      />

      <ClientReviewShareModal
        project={reviewProject}
        open={Boolean(reviewProject)}
        onClose={() => setReviewProject(null)}
      />

      <ModalDialog
        open={Boolean(moveTargetDeck)}
        onClose={() => setMoveTargetDeck(null)}
        title="Pindahkan Konten ke Workspace"
        description={
          moveTargetDeck
            ? `Pilih tujuan workspace untuk "${moveTargetDeck.title}". Konten akan otomatis dipisahkan ke workspace tersebut.`
            : undefined
        }
        maxWidthClass="w-full max-w-md"
        footer={
          <Button variant="secondary" onClick={() => setMoveTargetDeck(null)}>
            Batal
          </Button>
        }
      >
        {moveTargetDeck ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                void moveProjectToBrand(moveTargetDeck.id, null).then(() => {
                  pushToast({
                    title: 'Dipindahkan ke Personal Workspace',
                    description: moveTargetDeck.title,
                    variant: 'success',
                  });
                  setMoveTargetDeck(null);
                });
              }}
              className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition-colors hover:bg-[var(--surface-secondary)] cursor-pointer ${
                !moveTargetDeck.brandId
                  ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)] font-semibold'
                  : 'border-[var(--border-color)] bg-[var(--surface-primary)]'
              }`}
            >
              <div>
                <p className="font-semibold text-[var(--text-primary)]">Personal Workspace</p>
                <p className="text-[11px] text-[var(--text-muted)]">Konten pribadi tanpa kunci brand</p>
              </div>
              {!moveTargetDeck.brandId ? <Check className="h-4 w-4 text-[var(--editorial-highlight)]" /> : null}
            </button>

            {brands.map((brand) => {
              const isCurrent = moveTargetDeck.brandId === brand.id;
              return (
                <button
                  key={brand.id}
                  type="button"
                  onClick={() => {
                    void moveProjectToBrand(moveTargetDeck.id, brand).then(() => {
                      pushToast({
                        title: `Dipindahkan ke Brand: ${brand.name}`,
                        description: moveTargetDeck.title,
                        variant: 'success',
                      });
                      setMoveTargetDeck(null);
                    });
                  }}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition-colors hover:bg-[var(--surface-secondary)] cursor-pointer ${
                    isCurrent
                      ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)] font-semibold'
                      : 'border-[var(--border-color)] bg-[var(--surface-primary)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                      style={{ backgroundColor: brand.accentColor }}
                    />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--text-primary)]">{brand.name}</p>
                      <p className="truncate text-[11px] text-[var(--text-muted)]">
                        {brand.handle || brand.niche || brand.targetAudience}
                      </p>
                    </div>
                  </div>
                  {isCurrent ? <Check className="h-4 w-4 text-[var(--editorial-highlight)]" /> : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
