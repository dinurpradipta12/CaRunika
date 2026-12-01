import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  FileDown,
  FileText,
  Loader2,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { LinkedInIcon, ThreadsIcon } from '@/components/common/PlatformIcons';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ProFeatureLockCard } from '@/components/monetization/ProFeatureLockCard';
import { SocialTextPreview } from '@/features/create-hub/components/SocialTextPreview';
import {
  buildContentScriptPdfInputFromProject,
  exportContentScriptToPdf,
} from '@/services/export/contentScriptPdfExporter';
import { loadCozelPdfLogoDataUrl } from '@/services/export/pdfBrandLogo';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { CanonicalCarouselPayload } from '@/types/ai';
import { cn } from '@/utils/cn';
import {
  LINKEDIN_CHAR_LIMIT,
  LINKEDIN_FOLD_CHAR_LIMIT,
  THREADS_HARD_LIMIT,
  appendEmptyThreadPost,
  applyCanonicalPayloadToProject,
  classifyDeckChannel,
  formatAllThreadsForCopy,
  payloadToLinkedInText,
  payloadToThreadsPosts,
  projectToCanonicalPayload,
  removeThreadPost,
  reorderThreadPost,
  updateLinkedInTextInPayload,
  updateSlideTextInPayload,
} from '@/utils/socialTextFormatter';

export default function TextContentEditorPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();

  const projects = useProjectsStore((s) => s.projects);
  const loadingProjects = useProjectsStore((s) => s.loading);
  const loadProjects = useProjectsStore((s) => s.loadProjects);
  const getProjectById = useProjectsStore((s) => s.getProjectById);
  const saveProject = useProjectsStore((s) => s.saveProject);
  const displayName = useSettingsStore((s) => s.settings.displayName);
  const pushToast = useToastStore((s) => s.pushToast);

  const [draft, setDraft] = useState<CanonicalCarouselPayload | null>(null);
  const [sourceProjectId, setSourceProjectId] = useState<string | null>(null);
  const [mode, setMode] = useState<'threads' | 'linkedin'>('threads');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const storeProject = useMemo(
    () => projects.find((p) => p.id === projectId) || null,
    [projects, projectId]
  );

  useEffect(() => {
    if (!projectId) return;
    if (projects.length === 0) {
      void loadProjects();
    }
  }, [projectId, projects.length, loadProjects]);

  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      if (!projectId) return;
      const found = storeProject || (await getProjectById(projectId));
      if (cancelled || !found) return;
      if (sourceProjectId === found.id && draft) return;

      const canonical = projectToCanonicalPayload(found);
      const detected = classifyDeckChannel(found.platform);
      setDraft(canonical);
      setSourceProjectId(found.id);
      setMode(detected === 'linkedin' ? 'linkedin' : 'threads');
      setDirty(false);
    };
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [projectId, storeProject, getProjectById, sourceProjectId, draft]);

  const threadsPosts = useMemo(() => payloadToThreadsPosts(draft), [draft]);
  const linkedinSummary = useMemo(() => payloadToLinkedInText(draft), [draft]);

  const updateDraft = (updater: (prev: CanonicalCarouselPayload) => CanonicalCarouselPayload) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return updater(prev);
    });
    setDirty(true);
  };

  const handleChannelSwitch = (nextMode: 'threads' | 'linkedin') => {
    setMode(nextMode);
    updateDraft((prev) => ({
      ...prev,
      project: {
        ...prev.project,
        platform: nextMode === 'threads' ? 'Threads' : 'LinkedIn',
      },
    }));
  };

  const handleSave = async () => {
    if (!draft || !projectId) return;
    const baseProject = storeProject || (await getProjectById(projectId));
    if (!baseProject) return;

    setSaving(true);
    try {
      const updated = applyCanonicalPayloadToProject(baseProject, {
        ...draft,
        project: {
          ...draft.project,
          platform: mode === 'threads' ? 'Threads' : 'LinkedIn',
        },
      });
      await saveProject(updated);
      setDirty(false);
      pushToast({
        title: `Konten ${mode === 'threads' ? 'Threads' : 'LinkedIn'} tersimpan`,
        description: updated.title,
        variant: 'success',
      });
    } finally {
      setSaving(false);
    }
  };

  const [exportingPdf, setExportingPdf] = useState(false);

  const handleExportPdf = async () => {
    if (!draft) return;
    setExportingPdf(true);
    try {
      const baseProject =
        storeProject ||
        (projectId ? await getProjectById(projectId) : null);
      const merged = baseProject
        ? applyCanonicalPayloadToProject(baseProject, {
            ...draft,
            project: {
              ...draft.project,
              platform: mode === 'threads' ? 'Threads' : 'LinkedIn',
            },
          })
        : null;
      const logoDataUrl = await loadCozelPdfLogoDataUrl();
      if (merged) {
        exportContentScriptToPdf(buildContentScriptPdfInputFromProject(merged), {
          save: true,
          logoDataUrl,
        });
      }
      pushToast({
        title: 'Script PDF berhasil diunduh',
        description: draft.project.title,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal export PDF',
        description: err instanceof Error ? err.message : 'Coba ulangi beberapa saat lagi.',
        variant: 'error',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleCopy = async (key: string, text: string, label: string) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // ignore clipboard errors
    }
    setCopiedId(key);
    pushToast({ title: `${label} disalin`, variant: 'success' });
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === key ? null : curr));
    }, 1800);
  };

  if (loadingProjects && !draft) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Memuat editor teks...</span>
      </div>
    );
  }

  if (!draft) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="text-base font-semibold text-[var(--text-primary)]">
          Konten tidak ditemukan
        </p>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Item mungkin sudah dihapus dari Decks.
        </p>
        <Button className="mt-4" onClick={() => navigate('/decks')}>
          Kembali ke Decks
        </Button>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-3 px-2 py-3 sm:px-3">
      {/* Dedicated Text Content Editor Top Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-2.5 shadow-2xs">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Button size="xs" variant="ghost" onClick={() => navigate('/decks')}>
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Decks</span>
          </Button>

          <span className="h-4 w-px bg-[var(--border-color)]" />

          <div className="flex min-w-0 flex-1 items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
            <input
              type="text"
              aria-label="Judul konten"
              value={draft.project.title}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  project: { ...prev.project, title: e.target.value },
                }))
              }
              className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--border-color)] focus:border-[var(--editorial-highlight)] focus:bg-[var(--input-background)] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Format Switcher (Text Editor handles Threads & LinkedIn, separate from Visual Canvas Editor) */}
          <div className="inline-flex items-center rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => handleChannelSwitch('threads')}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-colors cursor-pointer',
                mode === 'threads'
                  ? 'bg-[var(--surface-primary)] font-semibold text-[var(--text-primary)] shadow-2xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              )}
            >
              <ThreadsIcon className="h-3 w-3" />
              <span>Threads</span>
            </button>
            <button
              type="button"
              onClick={() => handleChannelSwitch('linkedin')}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-colors cursor-pointer',
                mode === 'linkedin'
                  ? 'bg-[var(--surface-primary)] font-semibold text-[var(--text-primary)] shadow-2xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              )}
            >
              <LinkedInIcon className="h-3 w-3" />
              <span>LinkedIn</span>
            </button>
          </div>

          <Badge tone={dirty ? 'warning' : 'success'}>
            {dirty ? 'Belum disimpan' : 'Tersimpan'}
          </Badge>

          <Button
            size="xs"
            variant="outline"
            onClick={() =>
              void handleCopy(
                'header-copy',
                mode === 'threads'
                  ? formatAllThreadsForCopy(threadsPosts, true)
                  : linkedinSummary.fullText,
                mode === 'threads' ? 'Semua cabang Threads' : 'Post LinkedIn'
              )
            }
          >
            {copiedId === 'header-copy' ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{mode === 'threads' ? 'Salin Semua' : 'Salin Post'}</span>
          </Button>

          <Button
            size="xs"
            variant="outline"
            disabled={exportingPdf}
            onClick={() => void handleExportPdf()}
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>{exportingPdf ? 'Membuat PDF...' : 'Export PDF'}</span>
          </Button>

          <Button size="xs" variant="primary" disabled={saving} onClick={() => void handleSave()}>
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>Simpan Perubahan</span>
          </Button>
        </div>
      </header>

      {/* 2-Column Split: Left = Dedicated Text Editor | Right = Live Social Preview */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:h-[calc(100vh-146px)] min-h-[560px]">
        {/* Left Column: Structured Text Editor */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)]">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-color)] bg-[var(--surface-secondary)]/60 px-3.5 py-2.5">
            <div>
              <h1 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                {mode === 'threads' ? 'Editor Cabang Threads' : 'Editor Post LinkedIn'}
              </h1>
              <p className="text-[11px] text-[var(--text-muted)]">
                {mode === 'threads'
                  ? 'Susun, urutkan, dan rapikan teks tiap cabang post (target ideal <= 450 karakter, maks 500).'
                  : 'Edit satu naskah utuh dengan target 180–300 kata dan opening kuat sebelum lipatan "...selengkapnya".'}
              </p>
            </div>

            {mode === 'threads' ? (
              <Badge tone="neutral">{threadsPosts.length} cabang</Badge>
            ) : (
              <Badge
                tone={
                  linkedinSummary.wordCount >= 180 && linkedinSummary.wordCount <= 350
                    ? 'success'
                    : 'neutral'
                }
              >
                {linkedinSummary.wordCount} kata
              </Badge>
            )}
          </div>

          <div className="cs-scroller flex-1 space-y-3 overflow-y-auto p-3.5">
            {mode === 'threads' ? (
              <>
                {threadsPosts.map((post, idx) => (
                  <div
                    key={post.id}
                    className="space-y-2 rounded-2xl border border-[var(--border-color)] bg-[var(--app-background)] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent-color)] px-1.5 text-[10px] font-bold text-[var(--accent-foreground)]">
                          {idx + 1}
                        </span>
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          Post #{idx + 1}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums',
                            post.isOverLimit
                              ? 'bg-red-500/15 text-red-600'
                              : post.isNearLimit
                                ? 'bg-amber-500/15 text-amber-700'
                                : 'bg-[var(--surface-secondary)] text-[var(--text-muted)]'
                          )}
                        >
                          {post.charCount}/{THREADS_HARD_LIMIT}
                        </span>

                        <button
                          type="button"
                          aria-label={`Pindah Post #${idx + 1} ke atas`}
                          disabled={idx === 0}
                          onClick={() =>
                            updateDraft((prev) => reorderThreadPost(prev, idx, idx - 1))
                          }
                          className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Pindah Post #${idx + 1} ke bawah`}
                          disabled={idx === threadsPosts.length - 1}
                          onClick={() =>
                            updateDraft((prev) => reorderThreadPost(prev, idx, idx + 1))
                          }
                          className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Salin Post #${idx + 1}`}
                          onClick={() =>
                            void handleCopy(`post-${idx}`, post.text, `Post #${idx + 1}`)
                          }
                          className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {copiedId === `post-${idx}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {threadsPosts.length > 1 ? (
                          <button
                            type="button"
                            aria-label={`Hapus Post #${idx + 1}`}
                            onClick={() =>
                              updateDraft((prev) => removeThreadPost(prev, idx))
                            }
                            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--danger-color)] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <textarea
                      rows={4}
                      value={post.text}
                      onChange={(e) =>
                        updateDraft((prev) => updateSlideTextInPayload(prev, idx, e.target.value))
                      }
                      placeholder={`Tulis teks untuk cabang #${idx + 1}...`}
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] p-2.5 text-xs leading-relaxed text-[var(--text-primary)] focus:border-[var(--editorial-highlight)] focus:outline-none"
                    />
                  </div>
                ))}

                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => updateDraft((prev) => appendEmptyThreadPost(prev))}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah Cabang Thread</span>
                </Button>
              </>
            ) : (
              <div className="flex h-full flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/60 px-3 py-2 text-[11px]">
                  <span className="text-[var(--text-secondary)]">
                    Opening lipatan ideal: <strong className="text-[var(--text-primary)]">&le; {LINKEDIN_FOLD_CHAR_LIMIT} karakter</strong> ({linkedinSummary.previewFoldText.length} karakter sekarang)
                  </span>
                  <span
                    className={cn(
                      'font-mono font-semibold',
                      linkedinSummary.charCount > LINKEDIN_CHAR_LIMIT
                        ? 'text-red-500'
                        : 'text-[var(--text-muted)]'
                    )}
                  >
                    {linkedinSummary.charCount}/{LINKEDIN_CHAR_LIMIT}
                  </span>
                </div>

                <textarea
                  value={linkedinSummary.fullText}
                  onChange={(e) =>
                    updateDraft((prev) => updateLinkedInTextInPayload(prev, e.target.value))
                  }
                  placeholder="Tulis atau edit post LinkedIn di sini..."
                  className="min-h-[340px] flex-1 w-full rounded-2xl border border-[var(--border-color)] bg-[var(--input-background)] p-3.5 text-[13px] leading-relaxed text-[var(--text-primary)] focus:border-[var(--editorial-highlight)] focus:outline-none"
                />
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Live Social Preview */}
        <div className="flex min-h-0 flex-col">
          {useMonetizationStore.getState().isFreeRestricted() ? (
            <ProFeatureLockCard feature="text_live_view" />
          ) : (
            <SocialTextPreview
              mode={mode}
              payload={draft}
              defaultDisplayName={displayName || 'Creator'}
              onChangePayload={(next) => {
                setDraft(next);
                setDirty(true);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
