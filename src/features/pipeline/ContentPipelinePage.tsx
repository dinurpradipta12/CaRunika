import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  CheckCircle2,
  Clapperboard,
  Copy,
  ExternalLink,
  Kanban,
  Link2,
  MessageSquare,
  Plus,
  Search,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ClientReviewShareModal } from '@/features/pipeline/ClientReviewShareModal';
import {
  buildReviewShareUrl,
  listOwnerReviewLinks,
  resolveProjectPipelineStage,
  resolveReviewComment,
  toggleReviewLinkActive,
} from '@/services/pipeline/clientReviewService';
import { listVideoScripts, saveVideoScript } from '@/services/video/videoScriptStorage';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import {
  PIPELINE_STAGES,
  type ClientReviewCommentRecord,
  type ClientReviewLinkRecord,
  type PipelineStage,
} from '@/types/pipeline';
import type { Project } from '@/types/project';
import type { VideoScriptRecord } from '@/types/videoScript';
import { classifyDeckChannel } from '@/utils/socialTextFormatter';
import { formatRelativeDate } from '@/utils/time';

interface UnifiedPipelineItem {
  kind: 'project' | 'video';
  id: string;
  title: string;
  subtitle: string;
  channelBadge: string;
  brandId?: string | null;
  brandName?: string;
  stage: PipelineStage;
  scheduledDate?: string;
  updatedAt: string;
  project?: Project;
  video?: VideoScriptRecord;
  reviewLink?: ClientReviewLinkRecord;
  unresolvedComments: number;
}

export default function ContentPipelinePage() {
  const navigate = useNavigate();
  const projects = useProjectsStore((s) => s.projects);
  const updateProjectPipeline = useProjectsStore((s) => s.updateProjectPipeline);
  const brands = useBrandsStore((s) => s.brands);
  const activeBrandId = useBrandsStore((s) => s.activeBrandId);
  const pushToast = useToastStore((s) => s.pushToast);

  const [viewTab, setViewTab] = useState<'kanban' | 'reviews'>('kanban');
  const [brandOnly, setBrandOnly] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | 'project' | 'video'>('all');
  const [search, setSearch] = useState('');

  const [videoScripts, setVideoScripts] = useState<VideoScriptRecord[]>([]);
  const [reviewBundles, setReviewBundles] = useState<
    Array<{ link: ClientReviewLinkRecord; comments: ClientReviewCommentRecord[] }>
  >([]);
  const [shareProject, setShareProject] = useState<Project | null>(null);

  const activeBrand = brands.find((b) => b.id === activeBrandId) || null;

  const loadPipelineExtras = async () => {
    const [scripts, reviews] = await Promise.all([listVideoScripts(), listOwnerReviewLinks()]);
    setVideoScripts(scripts);
    setReviewBundles(reviews);

    // Sync any remote client approval / revision decisions onto local projects
    const currentProjects = useProjectsStore.getState().projects;
    for (const { link } of reviews) {
      const target = currentProjects.find((p) => p.id === link.projectId);
      if (!target) continue;
      const stage = resolveProjectPipelineStage(target);
      if (link.reviewStatus === 'approved' && (stage === 'client_review' || stage === 'revision')) {
        await updateProjectPipeline(target.id, { pipelineStage: 'approved' });
      } else if (link.reviewStatus === 'changes_requested' && stage === 'client_review') {
        await updateProjectPipeline(target.id, { pipelineStage: 'revision' });
      }
    }
  };

  useEffect(() => {
    void loadPipelineExtras();
  }, [projects.length]);

  const reviewByProjectId = useMemo(() => {
    const map = new Map<string, { link: ClientReviewLinkRecord; comments: ClientReviewCommentRecord[] }>();
    for (const bundle of reviewBundles) {
      map.set(bundle.link.projectId, bundle);
    }
    return map;
  }, [reviewBundles]);

  const unifiedItems = useMemo<UnifiedPipelineItem[]>(() => {
    const q = search.trim().toLowerCase();
    const list: UnifiedPipelineItem[] = [];

    if (typeFilter !== 'video') {
      for (const p of projects) {
        if (p.status === 'archived') continue;
        if (brandOnly && activeBrand && p.brandId !== activeBrand.id) continue;
        if (q && !p.title.toLowerCase().includes(q)) continue;

        const channel = classifyDeckChannel(p.platform);
        const revBundle = reviewByProjectId.get(p.id);
        const unresolved = revBundle
          ? revBundle.comments.filter((c) => !c.isResolved).length
          : 0;

        list.push({
          kind: 'project',
          id: p.id,
          title: p.title,
          subtitle: `${p.slides.length} slide • ${p.aspectRatio}`,
          channelBadge: channel === 'threads' ? 'Threads' : channel === 'linkedin' ? 'LinkedIn' : 'Carousel',
          brandId: p.brandId,
          brandName: p.brandSnapshot?.name,
          stage: resolveProjectPipelineStage(p),
          scheduledDate: p.scheduledDate,
          updatedAt: p.updatedAt,
          project: p,
          reviewLink: revBundle?.link,
          unresolvedComments: unresolved,
        });
      }
    }

    if (typeFilter !== 'project') {
      for (const v of videoScripts) {
        if (brandOnly && activeBrand && v.brandId !== activeBrand.id) continue;
        if (q && !v.title.toLowerCase().includes(q) && !v.topic.toLowerCase().includes(q)) continue;

        list.push({
          kind: 'video',
          id: v.id,
          title: v.title,
          subtitle: `${v.scenes.length} scene • ~${v.estimatedDurationSec} dtk`,
          channelBadge: v.platform === 'tiktok' ? 'TikTok' : v.platform === 'shorts' ? 'Shorts' : 'Reels',
          brandId: v.brandId,
          brandName: v.brandName,
          stage: v.pipelineStage,
          scheduledDate: v.scheduledDate,
          updatedAt: v.updatedAt,
          video: v,
          unresolvedComments: 0,
        });
      }
    }

    return list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [projects, videoScripts, typeFilter, brandOnly, activeBrand, search, reviewByProjectId]);

  const handleMoveStage = async (item: UnifiedPipelineItem, nextStage: PipelineStage) => {
    if (item.kind === 'project' && item.project) {
      await updateProjectPipeline(item.project.id, { pipelineStage: nextStage });
    } else if (item.kind === 'video' && item.video) {
      const saved = await saveVideoScript({ ...item.video, pipelineStage: nextStage });
      setVideoScripts((prev) => prev.map((x) => (x.id === saved.id ? saved : x)));
    }
    const label = PIPELINE_STAGES.find((s) => s.id === nextStage)?.label || nextStage;
    pushToast({ title: `Dipindah ke ${label}`, description: item.title, variant: 'success' });
  };

  const handleScheduleDate = async (item: UnifiedPipelineItem, dateStr: string) => {
    const nextStage: PipelineStage =
      dateStr && (item.stage === 'approved' || item.stage === 'drafting' || item.stage === 'idea')
        ? 'scheduled'
        : item.stage;
    if (item.kind === 'project' && item.project) {
      await updateProjectPipeline(item.project.id, {
        scheduledDate: dateStr || undefined,
        pipelineStage: nextStage,
      });
    } else if (item.kind === 'video' && item.video) {
      const saved = await saveVideoScript({
        ...item.video,
        scheduledDate: dateStr || undefined,
        pipelineStage: nextStage,
      });
      setVideoScripts((prev) => prev.map((x) => (x.id === saved.id ? saved : x)));
    }
  };

  const handleOpenItem = (item: UnifiedPipelineItem) => {
    if (item.kind === 'video') {
      navigate(`/reels?script=${item.id}`);
      return;
    }
    if (item.project) {
      const ch = classifyDeckChannel(item.project.platform);
      navigate(ch === 'carousel' ? `/deck/${item.project.id}` : `/text-editor/${item.project.id}`);
    }
  };

  const handleCopyReviewLink = async (link: ClientReviewLinkRecord) => {
    const url = buildReviewShareUrl(link.shareToken);
    try {
      await navigator.clipboard?.writeText(url);
    } catch {
      // ignore
    }
    pushToast({ title: 'Link Review disalin', description: link.projectTitle, variant: 'success' });
  };

  const visibleColumns = PIPELINE_STAGES;

  return (
    <div className="w-full space-y-4 px-2 py-3 sm:px-3">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[var(--editorial-highlight)]">
            Production &amp; Approval Workflow
          </p>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            Content Pipeline &amp; Client Review
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Pantau alur produksi Carousel, Threads, LinkedIn, dan Script Reels dari ide sampai disetujui klien dan dijadwalkan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewTab('kanban')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium cursor-pointer ${
                viewTab === 'kanban'
                  ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              Kanban Pipeline
            </button>
            <button
              type="button"
              onClick={() => setViewTab('reviews')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium cursor-pointer ${
                viewTab === 'reviews'
                  ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Inbox Review ({reviewBundles.length})
            </button>
          </div>

          <Button size="sm" variant="secondary" onClick={() => navigate('/reels')}>
            <Clapperboard className="h-3.5 w-3.5" />
            Script Reels
          </Button>
          <Button size="sm" onClick={() => navigate('/')}>
            <Plus className="h-3.5 w-3.5" />
            Buat Konten
          </Button>
        </div>
      </div>

      {/* Filters Row */}
      {viewTab === 'kanban' ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { id: 'all', label: 'Semua Format' },
              { id: 'project', label: 'Carousel & Teks' },
              { id: 'video', label: 'Reels / TikTok' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium cursor-pointer ${
                  typeFilter === opt.id
                    ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}

            {activeBrand ? (
              <button
                type="button"
                onClick={() => setBrandOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer ${
                  brandOnly
                    ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold'
                    : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: activeBrand.accentColor }}
                />
                {brandOnly ? `Brand: ${activeBrand.name}` : 'Semua Brand'}
              </button>
            ) : null}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari judul konten..."
              className="w-full rounded-full border border-[var(--border-color)] bg-[var(--input-background)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)]"
            />
          </div>
        </div>
      ) : null}

      {/* Kanban Board */}
      {viewTab === 'kanban' ? (
        <div className="flex gap-2.5 overflow-x-auto pb-4">
          {visibleColumns.map((col) => {
            const colItems = unifiedItems.filter((item) => item.stage === col.id);
            return (
              <section
                key={col.id}
                aria-label={`Kolom ${col.label}`}
                className="flex min-h-[420px] w-[280px] shrink-0 flex-col gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-2.5"
              >
                <div className="flex items-center justify-between gap-2 px-1 py-0.5">
                  <div>
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold ${col.badgeTone}`}>
                      {col.label}
                    </span>
                  </div>
                  <Badge>{colItems.length}</Badge>
                </div>

                {colItems.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--border-color)] p-4 text-center text-[11px] text-[var(--text-muted)]">
                    Belum ada konten di tahap {col.shortLabel}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {colItems.map((item) => (
                      <article
                        key={`${item.kind}-${item.id}`}
                        className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2.5 shadow-2xs space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenItem(item)}
                            className="line-clamp-2 text-left text-xs font-bold text-[var(--text-primary)] hover:underline cursor-pointer"
                          >
                            {item.title}
                          </button>
                          <Badge className="shrink-0">{item.channelBadge}</Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-[var(--text-muted)]">
                          <span>{item.subtitle}</span>
                          {item.brandName ? <span>• {item.brandName}</span> : null}
                        </div>

                        {item.reviewLink ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                item.reviewLink.reviewStatus === 'approved'
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700'
                                  : item.reviewLink.reviewStatus === 'changes_requested'
                                    ? 'border-rose-500/30 bg-rose-500/10 text-rose-700'
                                    : 'border-amber-500/30 bg-amber-500/10 text-amber-700'
                              }`}
                            >
                              <CheckCircle2 className="h-2.5 w-2.5" />
                              {item.reviewLink.reviewStatus === 'approved'
                                ? 'Approved'
                                : item.reviewLink.reviewStatus === 'changes_requested'
                                  ? 'Revisi Klien'
                                  : 'Review Aktif'}
                            </span>
                            {item.unresolvedComments > 0 ? (
                              <Badge>{item.unresolvedComments} catatan</Badge>
                            ) : null}
                          </div>
                        ) : null}

                        <div className="flex items-center gap-1.5 border-t border-[var(--border-color)] pt-2">
                          <label className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                            <Calendar className="h-3 w-3 shrink-0" />
                            <input
                              type="date"
                              aria-label={`Jadwal publish ${item.title}`}
                              value={item.scheduledDate || ''}
                              onChange={(e) => void handleScheduleDate(item, e.target.value)}
                              className="w-[108px] rounded-md border border-[var(--border-color)] bg-[var(--input-background)] px-1.5 py-0.5 text-[10px] text-[var(--text-primary)]"
                            />
                          </label>

                          <select
                            aria-label={`Pindah tahap ${item.title}`}
                            value={item.stage}
                            onChange={(e) => void handleMoveStage(item, e.target.value as PipelineStage)}
                            className="ml-auto max-w-[116px] rounded-md border border-[var(--border-color)] bg-[var(--input-background)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--text-primary)]"
                          >
                            {PIPELINE_STAGES.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.shortLabel}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center justify-between gap-1.5 pt-0.5">
                          {item.kind === 'project' && item.project ? (
                            <button
                              type="button"
                              onClick={() => setShareProject(item.project!)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-1 text-[10.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
                            >
                              <Link2 className="h-3 w-3" />
                              Link Review
                            </button>
                          ) : (
                            <span />
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenItem(item)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2 py-1 text-[10.5px] font-semibold text-[var(--text-primary)] hover:opacity-90 cursor-pointer"
                          >
                            Buka
                            <ExternalLink className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        /* Client Review Inbox */
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {reviewBundles.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)] p-8 text-center">
              <Link2 className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
              <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                Belum Ada Link Review Klien
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Buka salah satu Carousel di Decks atau tombol &ldquo;Link Review&rdquo; pada Kanban di atas untuk membuat tautan review klien.
              </p>
            </div>
          ) : (
            reviewBundles.map(({ link, comments }) => {
              const unresolved = comments.filter((c) => !c.isResolved);
              return (
                <article
                  key={link.id}
                  className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-[var(--text-primary)]">{link.projectTitle}</h2>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {link.platform} • {link.slidesSnapshot.length} Slide
                        {link.brandName ? ` • ${link.brandName}` : ''} • Update {formatRelativeDate(link.updatedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge
                        className={
                          link.reviewStatus === 'approved'
                            ? 'bg-emerald-500/15 text-emerald-700'
                            : link.reviewStatus === 'changes_requested'
                              ? 'bg-rose-500/15 text-rose-700'
                              : 'bg-amber-500/15 text-amber-700'
                        }
                      >
                        {link.reviewStatus === 'approved'
                          ? 'Approved'
                          : link.reviewStatus === 'changes_requested'
                            ? 'Perlu Revisi'
                            : 'Menunggu'}
                      </Badge>
                      {!link.isActive ? <Badge>Nonaktif</Badge> : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="secondary" onClick={() => void handleCopyReviewLink(link)}>
                      <Copy className="h-3.5 w-3.5" />
                      Salin Link
                    </Button>
                    <a
                      href={buildReviewShareUrl(link.shareToken)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Buka Halaman Klien
                    </a>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void toggleReviewLinkActive(link.id, !link.isActive).then(() => loadPipelineExtras())
                      }
                    >
                      {link.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </Button>
                  </div>

                  <div className="space-y-2 border-t border-[var(--border-color)] pt-2.5">
                    <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Catatan Klien ({unresolved.length} belum selesai / {comments.length} total)
                    </p>
                    {comments.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">Belum ada komentar klien.</p>
                    ) : (
                      <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                        {comments.map((c) => (
                          <div
                            key={c.id}
                            className={`rounded-xl border border-[var(--border-color)] p-2 text-xs ${
                              c.isResolved ? 'opacity-60' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[var(--text-primary)]">
                                {c.reviewerName}{' '}
                                <span className="font-normal text-[var(--text-muted)]">
                                  ({c.slideIndex !== null ? `Slide ${c.slideIndex + 1}` : 'Umum'})
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void resolveReviewComment(c.id, !c.isResolved).then(() => loadPipelineExtras())
                                }
                                className="text-[11px] font-medium text-[var(--editorial-highlight)] hover:underline cursor-pointer"
                              >
                                {c.isResolved ? 'Buka Lagi' : 'Tandai Selesai'}
                              </button>
                            </div>
                            <p className="mt-1 text-[var(--text-secondary)]">{c.comment}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      <ClientReviewShareModal
        project={shareProject}
        open={Boolean(shareProject)}
        onClose={() => {
          setShareProject(null);
          void loadPipelineExtras();
        }}
      />
    </div>
  );
}
