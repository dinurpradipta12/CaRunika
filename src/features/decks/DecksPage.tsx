import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  Check,
  CheckSquare,
  Copy,
  FileText,
  FolderInput,
  Link2,
  Plus,
  RotateCcw,
  Search,
  Square,
  Trash2,
} from 'lucide-react';
import {
  LinkedInIcon,
  ThreadsIcon,
} from '@/components/common/PlatformIcons';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { ModalDialog } from '@/components/modals/ModalDialog';
import { NotionScriptPreview } from '@/features/create-hub/components/NotionScriptPreview';
import { ClientReviewShareModal } from '@/features/pipeline/ClientReviewShareModal';
import { formatCarouselScriptText } from '@/services/ai/agentSkills';
import { matchesActiveBrandScope } from '@/services/brands/brandVoiceService';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { CanonicalCarouselPayload } from '@/types/ai';
import type { Project } from '@/types/project';
import {
  applyCanonicalPayloadToProject,
  classifyDeckChannel,
  formatAllThreadsForCopy,
  payloadToLinkedInText,
  payloadToThreadsPosts,
  projectToCanonicalPayload,
} from '@/utils/socialTextFormatter';
import { formatRelativeDate } from '@/utils/time';

type PlatformFilter = 'all' | 'script' | 'threads' | 'linkedin';

export default function DecksPage() {
  const navigate = useNavigate();
  const projects = useProjectsStore((s) => s.projects);
  const brands = useBrandsStore((s) => s.brands);
  const activeBrandId = useBrandsStore((s) => s.activeBrandId);
  const duplicateProject = useProjectsStore((s) => s.duplicateProject);
  const archiveProject = useProjectsStore((s) => s.archiveProject);
  const restoreProject = useProjectsStore((s) => s.restoreProject);
  const deleteProject = useProjectsStore((s) => s.deleteProject);
  const deleteProjectsBulk = useProjectsStore((s) => s.deleteProjectsBulk);
  const saveProject = useProjectsStore((s) => s.saveProject);
  const moveProjectToBrand = useProjectsStore((s) => s.moveProjectToBrand);
  const pushToast = useToastStore((s) => s.pushToast);

  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all');
  const [search, setSearch] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [copiedDeckId, setCopiedDeckId] = useState<string | null>(null);
  const [reviewProject, setReviewProject] = useState<Project | null>(null);
  const [moveTargetDeck, setMoveTargetDeck] = useState<Project | null>(null);
  const [activeNoteProject, setActiveNoteProject] = useState<Project | null>(null);
  const [activeNotePayload, setActiveNotePayload] = useState<CanonicalCarouselPayload | null>(null);
  const [noteDirty, setNoteDirty] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const activeBrand = brands.find((b) => b.id === activeBrandId) || null;

  const openNoteModal = (deck: Project) => {
    setActiveNoteProject(deck);
    setActiveNotePayload(projectToCanonicalPayload(deck));
    setNoteDirty(false);
  };

  const closeNoteModal = () => {
    setActiveNoteProject(null);
    setActiveNotePayload(null);
    setNoteDirty(false);
  };

  const handleSaveNoteModal = async () => {
    if (!activeNoteProject || !activeNotePayload || savingNote) return;
    setSavingNote(true);
    try {
      const updatedProject = applyCanonicalPayloadToProject(activeNoteProject, activeNotePayload);
      const saved = await saveProject(updatedProject);
      setActiveNoteProject(saved);
      setNoteDirty(false);
      pushToast({
        title: 'Script berhasil disimpan',
        description: saved.title,
        variant: 'success',
      });
    } finally {
      setSavingNote(false);
    }
  };

  useEffect(() => {
    if (!activeNoteProject) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeNoteModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeNoteProject]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects
      .filter((p) => (tab === 'archived' ? p.status === 'archived' : p.status !== 'archived'))
      .filter((p) => matchesActiveBrandScope(p.brandId, activeBrandId))
      .filter((p) => (q ? p.title.toLowerCase().includes(q) : true));
  }, [projects, tab, search, activeBrandId]);

  const { scriptDecks, threadsDecks, linkedinDecks } = useMemo(() => {
    const script: Project[] = [];
    const threads: Project[] = [];
    const linkedin: Project[] = [];

    for (const item of filtered) {
      const channel = classifyDeckChannel(item.platform);
      if (channel === 'threads') threads.push(item);
      else if (channel === 'linkedin') linkedin.push(item);
      else script.push(item);
    }

    return {
      scriptDecks: script,
      threadsDecks: threads,
      linkedinDecks: linkedin,
    };
  }, [filtered]);

  const visibleDecks = useMemo(() => {
    if (platformFilter === 'script') return scriptDecks;
    if (platformFilter === 'threads') return threadsDecks;
    if (platformFilter === 'linkedin') return linkedinDecks;
    return [...scriptDecks, ...threadsDecks, ...linkedinDecks];
  }, [platformFilter, scriptDecks, threadsDecks, linkedinDecks]);

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allVisibleSelected =
    visibleDecks.length > 0 && visibleDecks.every((d) => selectedIdSet.has(d.id));

  useEffect(() => {
    const existingIds = new Set(projects.map((p) => p.id));
    setSelectedIds((prev) => {
      const next = prev.filter((id) => existingIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [projects]);

  const toggleSelectDeck = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleDecks.map((d) => d.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) =>
        Array.from(new Set([...prev, ...visibleDecks.map((d) => d.id)]))
      );
    }
  };

  const handleExitSelection = () => {
    setSelectionMode(false);
    setSelectedIds([]);
  };

  const handleCopySelected = async () => {
    const chosen = projects.filter((p) => selectedIdSet.has(p.id));
    if (chosen.length === 0) return;
    const sections = chosen.map((deck) => {
      const canonical = projectToCanonicalPayload(deck);
      const ch = classifyDeckChannel(deck.platform);
      const body =
        ch === 'threads'
          ? formatAllThreadsForCopy(payloadToThreadsPosts(canonical), true)
          : ch === 'linkedin'
            ? payloadToLinkedInText(canonical).fullText
            : formatCarouselScriptText(canonical);
      return `=== ${deck.title} (${ch.toUpperCase()}) ===\n${body}`;
    });
    try {
      await navigator.clipboard?.writeText(sections.join('\n\n'));
    } catch {
      // ignore clipboard errors
    }
    pushToast({
      title: `${chosen.length} script disalin`,
      description: 'Seluruh script terpilih siap ditempel.',
      variant: 'success',
    });
  };

  const handleCopyDeck = async (deck: Project, channel: 'script' | 'threads' | 'linkedin') => {
    const canonical = projectToCanonicalPayload(deck);
    const text =
      channel === 'threads'
        ? formatAllThreadsForCopy(payloadToThreadsPosts(canonical), true)
        : channel === 'linkedin'
          ? payloadToLinkedInText(canonical).fullText
          : formatCarouselScriptText(canonical);
    if (!text.trim()) return;

    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // ignore clipboard errors
    }
    setCopiedDeckId(deck.id);
    pushToast({
      title:
        channel === 'threads'
          ? 'Konten Threads disalin'
          : channel === 'linkedin'
            ? 'Post LinkedIn disalin'
            : 'Script disalin',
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
            Your Space
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Kumpulan script yang sudah kamu buat berdasarkan platform — buka, edit, atau salin kapan saja.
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
              placeholder="Cari judul script..."
              className="w-full rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)]"
            />
          </div>

          <Button size="sm" onClick={() => navigate('/create')}>
            <Plus className="h-3.5 w-3.5" />
            Buat Script
          </Button>
        </div>
      </div>

      {/* Platform Filter Pills & Multi-Select Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'all', label: `Semua (${filtered.length})` },
              { key: 'script', label: `Script (${scriptDecks.length})` },
              { key: 'threads', label: `Threads (${threadsDecks.length})` },
              { key: 'linkedin', label: `LinkedIn (${linkedinDecks.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setPlatformFilter(item.key)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                platformFilter === item.key
                  ? 'border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                  : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {visibleDecks.length > 0 ? (
          <Button
            size="xs"
            variant={selectionMode || selectedIds.length > 0 ? 'primary' : 'outline'}
            onClick={() => {
              if (selectionMode || selectedIds.length > 0) {
                handleExitSelection();
              } else {
                setSelectionMode(true);
              }
            }}
          >
            <CheckSquare className="h-3.5 w-3.5" />
            {selectionMode || selectedIds.length > 0 ? 'Selesai Pilih' : 'Pilih'}
          </Button>
        ) : null}
      </div>

      {/* Multi-Select Action Bar */}
      {selectionMode || selectedIds.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/85 px-3.5 py-2 text-xs shadow-2xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[var(--text-primary)]">
              {selectedIds.length} dipilih
            </span>
            <button
              type="button"
              onClick={handleToggleSelectAllVisible}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
            >
              {allVisibleSelected ? (
                <CheckSquare className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
              ) : (
                <Square className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              )}
              <span>
                {allVisibleSelected
                  ? 'Batal Pilih Semua'
                  : `Pilih Semua (${visibleDecks.length})`}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="xs"
              variant="outline"
              disabled={selectedIds.length === 0}
              onClick={() => void handleCopySelected()}
            >
              <Copy className="h-3 w-3" />
              Salin Terpilih
            </Button>
            <Button
              size="xs"
              variant="danger"
              disabled={selectedIds.length === 0 || bulkDeleting}
              onClick={() => setBulkDeleteConfirmOpen(true)}
            >
              <Trash2 className="h-3 w-3" />
              Hapus Terpilih ({selectedIds.length})
            </Button>
          </div>
        </div>
      ) : null}

      {/* Platform Sections with 5–6 Column Card Grid */}
      {(() => {
        const groups = [
          {
            key: 'script' as const,
            title: 'Script',
            subtitle: 'Dokumen script & outline',
            icon: <FileText className="h-3.5 w-3.5" />,
            items: scriptDecks,
            emptyHint: 'Buat script di Cozel Assistant lalu klik Simpan Script agar tampil di sini.',
          },
          {
            key: 'threads' as const,
            title: 'Threads',
            subtitle: 'Teks bercabang • siap posting',
            icon: <ThreadsIcon className="h-3.5 w-3.5" />,
            items: threadsDecks,
            emptyHint: 'Buat konten Threads di Cozel Assistant — otomatis tersimpan di sini.',
          },
          {
            key: 'linkedin' as const,
            title: 'LinkedIn',
            subtitle: 'Post perspektif • siap posting',
            icon: <LinkedInIcon className="h-3.5 w-3.5" />,
            items: linkedinDecks,
            emptyHint: 'Buat konten LinkedIn di Cozel Assistant — otomatis tersimpan di sini.',
          },
        ].filter((g) => (platformFilter === 'all' ? g.items.length > 0 : g.key === platformFilter));

        if (groups.length === 0) {
          return (
            <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)]/70 p-10 text-center">
              <FileText className="mx-auto h-7 w-7 text-[var(--text-muted)]" />
              <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                {tab === 'archived' ? 'Belum ada script di arsip' : 'Belum ada script tersimpan'}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Buat script di Cozel Assistant lalu simpan — hasilnya otomatis terkumpul rapi berdasarkan platform.
              </p>
              <Button size="sm" className="mt-4" onClick={() => navigate('/create')}>
                <Plus className="h-3.5 w-3.5" />
                Buat Script Pertama
              </Button>
            </div>
          );
        }

        return (
          <div className="space-y-5">
            {groups.map((group) => (
              <section
                key={group.key}
                aria-label={`Kumpulan ${group.title}`}
                className="space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-color)]/70 pb-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)]">
                      {group.icon}
                    </div>
                    <div>
                      <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                        {group.title}
                      </h2>
                      <p className="text-[10.5px] text-[var(--text-muted)]">{group.subtitle}</p>
                    </div>
                  </div>
                  <Badge tone="neutral">{group.items.length}</Badge>
                </div>

                {group.items.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)]/60 p-6 text-center text-xs text-[var(--text-muted)]">
                    <p className="font-medium text-[var(--text-primary)]">
                      {tab === 'archived'
                        ? `Tidak ada arsip ${group.title}`
                        : `Belum ada script ${group.title}`}
                    </p>
                    <p className="mt-1 text-[11px]">{group.emptyHint}</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6">
                    {group.items.map((deck) => {
                      const canonical = projectToCanonicalPayload(deck);
                      const isCopied = copiedDeckId === deck.id;
                      let badgeLabel = `${deck.slides.length} bag.`;
                      let snippet = '';

                      if (group.key === 'threads') {
                        const posts = payloadToThreadsPosts(canonical);
                        badgeLabel = `${posts.length} cbg`;
                        snippet = posts[0]?.text || '';
                      } else if (group.key === 'linkedin') {
                        const summary = payloadToLinkedInText(canonical);
                        badgeLabel = `${summary.wordCount} kata`;
                        snippet = summary.fullText || '';
                      } else {
                        const s0 = canonical.slides[0];
                        snippet = [s0?.headline?.trim(), s0?.body?.trim()]
                          .filter(Boolean)
                          .join('\n');
                      }

                      const isSelected = selectedIdSet.has(deck.id);
                      const isSelectActive = selectionMode || selectedIds.length > 0;

                      return (
                        <article
                          key={deck.id}
                          className="group relative flex flex-col gap-1.5"
                        >
                          {/* Selection Checkbox */}
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={isSelected}
                            aria-label={`Pilih ${deck.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSelectDeck(deck.id);
                              if (!selectionMode) setSelectionMode(true);
                            }}
                            className={`absolute left-2 top-2 z-10 flex h-5 w-5 items-center justify-center rounded-full border transition-all cursor-pointer ${
                              isSelected
                                ? 'border-[var(--editorial-highlight)] bg-[var(--editorial-highlight)] text-white opacity-100 shadow-xs'
                                : isSelectActive
                                  ? 'border-[var(--border-color)] bg-[var(--surface-primary)]/95 text-transparent opacity-100 hover:border-[var(--editorial-highlight)]'
                                  : 'border-[var(--border-color)] bg-[var(--surface-primary)]/90 text-transparent opacity-0 group-hover:opacity-100 hover:border-[var(--editorial-highlight)]'
                            }`}
                          >
                            <Check className="h-3 w-3" strokeWidth={3} />
                          </button>

                          {/* iPhone Notes Gallery Paper Card */}
                          <button
                            type="button"
                            onClick={() => {
                              if (isSelectActive) {
                                toggleSelectDeck(deck.id);
                              } else {
                                openNoteModal(deck);
                              }
                            }}
                            className={`flex aspect-[4/3.6] w-full flex-col overflow-hidden rounded-2xl border bg-[var(--surface-primary)] p-3 text-left shadow-2xs transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editorial-highlight)] cursor-pointer ${
                              isSelected
                                ? 'border-[var(--editorial-highlight)] ring-2 ring-[var(--editorial-highlight)]/30 shadow-md'
                                : 'border-[var(--border-color)] hover:-translate-y-0.5 hover:border-[var(--editorial-highlight)]/60 hover:shadow-md'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 pb-1.5 pl-5 text-[9.5px] text-[var(--text-muted)]">
                              <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide">
                                {group.icon}
                                <span>{group.title}</span>
                              </span>
                              <span className="rounded-full bg-[var(--surface-secondary)] px-1.5 py-0.5 font-medium text-[var(--text-secondary)]">
                                {badgeLabel}
                              </span>
                            </div>

                            <h3 className="line-clamp-2 text-[11.5px] font-bold leading-snug text-[var(--text-primary)]">
                              {deck.title}
                            </h3>

                            <div className="my-1.5 border-b border-[var(--border-color)]/50" />

                            <p className="line-clamp-5 whitespace-pre-wrap text-[10.5px] leading-[1.45] text-[var(--text-secondary)]">
                              {snippet || 'Belum ada isi catatan.'}
                            </p>
                          </button>

                          {/* Caption & Meta below Note Card (iPhone Notes Gallery style) */}
                          <div className="px-1 text-center">
                            <button
                              type="button"
                              onClick={() => openNoteModal(deck)}
                              className="block w-full truncate text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--editorial-highlight)] cursor-pointer"
                            >
                              {deck.title}
                            </button>
                            <p className="mt-0.5 text-[10.5px] text-[var(--text-muted)]">
                              {formatRelativeDate(deck.updatedAt)} · {group.title}
                            </p>
                          </div>

                          {/* Subtle Quick Actions Bar */}
                          <div className="flex items-center justify-center gap-0.5 opacity-75 transition-opacity group-hover:opacity-100">
                            <button
                              type="button"
                              aria-label={`Salin ${deck.title}`}
                              title="Salin Script"
                              onClick={() => void handleCopyDeck(deck, group.key)}
                              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              {isCopied ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                            {renderSharedIconActions(deck)}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            ))}
          </div>
        );
      })()}

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Hapus konten permanen?"
        description="Konten beserta riwayat versinya akan dihapus permanen dari perangkat ini dan database cloud."
        confirmLabel="Hapus Permanen"
        destructive
        onCancel={() => setDeleteId(null)}
        onConfirm={async () => {
          if (deleteId) {
            await deleteProject(deleteId);
            if (activeNoteProject?.id === deleteId) closeNoteModal();
            pushToast({ title: 'Konten dihapus hingga ke database', variant: 'info' });
          }
          setDeleteId(null);
        }}
      />

      <ConfirmDialog
        open={bulkDeleteConfirmOpen}
        title={`Hapus ${selectedIds.length} script permanen?`}
        description="Seluruh script yang dipilih beserta riwayat versinya akan dihapus permanen dari perangkat ini dan database cloud."
        confirmLabel={bulkDeleting ? 'Menghapus...' : `Hapus ${selectedIds.length} Script`}
        destructive
        onCancel={() => {
          if (!bulkDeleting) setBulkDeleteConfirmOpen(false);
        }}
        onConfirm={async () => {
          if (bulkDeleting || selectedIds.length === 0) return;
          setBulkDeleting(true);
          try {
            const count = await deleteProjectsBulk(selectedIds);
            if (activeNoteProject && selectedIdSet.has(activeNoteProject.id)) {
              closeNoteModal();
            }
            handleExitSelection();
            setBulkDeleteConfirmOpen(false);
            pushToast({
              title: `${count} script dihapus permanen`,
              description: 'Data lokal dan database cloud sudah dibersihkan.',
              variant: 'success',
            });
          } finally {
            setBulkDeleting(false);
          }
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

      {/* Notion-style Script Editor Modal */}
      {activeNoteProject && activeNotePayload ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Editor Script: ${activeNoteProject.title}`}
          onClick={closeNoteModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] shadow-2xl"
          >
            <NotionScriptPreview
              payload={activeNotePayload}
              defaultTopicLabel={activeBrand?.name || 'Personal Workspace'}
              onChangePayload={(next) => {
                setActiveNotePayload(next);
                setNoteDirty(true);
              }}
              onSaveScript={() => void handleSaveNoteModal()}
              savingScript={savingNote}
              savedScriptId={activeNoteProject.id}
              saveLabel="Simpan"
              isDirty={noteDirty}
              onClose={closeNoteModal}
              onOpenTextEditor={(id) => {
                closeNoteModal();
                navigate(`/text-editor/${id}`);
              }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
