import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  CalendarRange,
  CheckCircle2,
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  Kanban,
  Layers,
  Link2,
  Loader2,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  Table2,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { SlideCanvasPreviewImg } from '@/components/common/SlideCanvasPreviewImg';
import { ProFeatureLockCard } from '@/components/monetization/ProFeatureLockCard';
import { generateProjectThumbnail } from '@/utils/thumbnail';
import {
  ContentPhasingTimelineBoard,
  type PhasingItemContentDetail,
} from '@/features/ideation/ContentPhasingTimelineBoard';
import { ShadowSlideCanvas } from '@/features/carousel-studio/components/ShadowSlideCanvas';
import { ClientReviewShareModal } from '@/features/pipeline/ClientReviewShareModal';
import { listVaultItems } from '@/services/assets/assetVaultService';
import { matchesActiveBrandScope } from '@/services/brands/brandVoiceService';
import { db } from '@/services/storage/db';
import {
  convertStudioDeckToProject,
  listStudioDecks,
  saveStudioDeck,
} from '@/services/studio/carouselStudioEngine';
import { exportAllStudioSlidesZip } from '@/services/studio/studioExporter';
import {
  buildContentScriptPdfInputFromPlainText,
  buildContentScriptPdfInputFromProject,
  exportContentScriptToPdf,
} from '@/services/export/contentScriptPdfExporter';
import { loadCozelPdfLogoDataUrl } from '@/services/export/pdfBrandLogo';
import { exportVideoScriptToPdf } from '@/services/export/videoScriptPdfExporter';
import {
  buildFallbackPhasingPlanFromPlannedItems,
  moveSavedPhasingItemDate,
  removeSavedPhasingItem,
  rescheduleSavedPhasingPlan,
} from '@/services/ideation/phasingEngine';
import {
  buildReviewShareUrl,
  createOrRefreshReviewLink,
  listOwnerReviewLinks,
  resolveProjectPipelineStage,
  resolveReviewComment,
  toggleReviewLinkActive,
} from '@/services/pipeline/clientReviewService';
import {
  deletePlannedContentItem,
  listPlannedContentItems,
  loadExportedPhasingPlan,
  saveExportedPhasingPlan,
  syncPlannedContentItemsFromCloud,
  updatePlannedContentItem,
  type ContentPlanRow,
  type PlannedContentItem,
} from '@/services/pipeline/contentPlanService';
import { listVideoScripts, saveVideoScript } from '@/services/video/videoScriptStorage';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { AssetVaultItem } from '@/types/assetVault';
import type { StudioDeck } from '@/types/carouselStudio';
import type {
  ContentPhasingTimelinePlan,
  PhasingStrategyId,
  ScheduledContentItem,
} from '@/types/phasing';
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
  kind: 'project' | 'video' | 'studio';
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
  studioDeck?: StudioDeck;
  reviewLink?: ClientReviewLinkRecord;
  unresolvedComments: number;
}

export default function ContentPipelinePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const projects = useProjectsStore((s) => s.projects);
  const updateProjectPipeline = useProjectsStore((s) => s.updateProjectPipeline);
  const authUid = useAuthStore((s) => s.user?.uid || '');
  const brands = useBrandsStore((s) => s.brands);
  const activeBrandId = useBrandsStore((s) => s.activeBrandId);
  const isFreeRestricted = useMonetizationStore((s) => s.isFreeRestricted());
  const pushToast = useToastStore((s) => s.pushToast);

  const initialTab = searchParams.get('tab');
  const [viewTab, setViewTab] = useState<'kanban' | 'plan' | 'reviews'>(
    initialTab === 'plan' ? 'plan' : initialTab === 'reviews' ? 'reviews' : 'kanban'
  );
  const [planSubView, setPlanSubView] = useState<'table' | 'phasing'>(
    searchParams.get('view') === 'phasing' ? 'phasing' : 'table'
  );
  const [typeFilter, setTypeFilter] = useState<'all' | 'project' | 'video'>('all');
  const [search, setSearch] = useState('');

  const [videoScripts, setVideoScripts] = useState<VideoScriptRecord[]>([]);
  const [studioDecks, setStudioDecks] = useState<StudioDeck[]>([]);
  const [vaultItems, setVaultItems] = useState<AssetVaultItem[]>([]);
  const [customFontCss, setCustomFontCss] = useState('');
  const [exportingStudioId, setExportingStudioId] = useState<string | null>(null);
  const [openingComplexId, setOpeningComplexId] = useState<string | null>(null);
  const [plannedItems, setPlannedItems] = useState<PlannedContentItem[]>([]);
  const [savedPhasingPlan, setSavedPhasingPlan] = useState<ContentPhasingTimelinePlan | null>(null);
  const [reviewBundles, setReviewBundles] = useState<
    Array<{ link: ClientReviewLinkRecord; comments: ClientReviewCommentRecord[] }>
  >([]);
  const [shareProject, setShareProject] = useState<Project | null>(null);
  const [creatingPreviewId, setCreatingPreviewId] = useState<string | null>(null);

  const activeBrand = brands.find((b) => b.id === activeBrandId) || null;

  const loadPipelineExtras = async () => {
    const scopeBrandId = activeBrandId ?? null;
    // Fast local hydration first
    const localPlanItems = listPlannedContentItems(scopeBrandId);
    setPlannedItems(localPlanItems);
    const storedPhasing = loadExportedPhasingPlan(scopeBrandId);
    if (storedPhasing && storedPhasing.items.length > 0) {
      setSavedPhasingPlan(storedPhasing);
    } else if (localPlanItems.length > 0) {
      setSavedPhasingPlan(buildFallbackPhasingPlanFromPlannedItems(localPlanItems, activeBrand?.name));
    } else {
      setSavedPhasingPlan(null);
    }

    // Hydrate local Studio / Carousel Agent decks, Vault assets, and custom fonts first
    // so slow or failing cloud requests can never hide generated cards from Pipeline.
    try {
      const [decks, vault, fonts] = await Promise.all([
        listStudioDecks(),
        listVaultItems(),
        db.fonts.toArray(),
      ]);
      setStudioDecks(decks);
      setVaultItems(vault);
      const fontBlocks: string[] = [];
      for (const f of fonts) {
        if (!f.dataUrl) continue;
        const fmt = f.format === 'woff2' ? 'woff2' : f.format === 'otf' ? 'opentype' : 'truetype';
        fontBlocks.push(
          `@font-face { font-family: '${f.family}'; src: url('${f.dataUrl}') format('${fmt}'); font-weight: 100 900; font-display: swap; }`
        );
      }
      setCustomFontCss(fontBlocks.join('\n'));
    } catch {
      // Keep previously loaded local decks intact on transient IndexedDB error
    }

    let scripts: VideoScriptRecord[] = [];
    let reviews: Array<{ link: ClientReviewLinkRecord; comments: ClientReviewCommentRecord[] }> = [];
    let syncedPlanItems: PlannedContentItem[] = localPlanItems;
    try {
      const settled = await Promise.allSettled([
        listVideoScripts(scopeBrandId),
        listOwnerReviewLinks(scopeBrandId),
        syncPlannedContentItemsFromCloud(scopeBrandId),
      ]);
      if (settled[0].status === 'fulfilled') scripts = settled[0].value;
      if (settled[1].status === 'fulfilled') reviews = settled[1].value;
      if (settled[2].status === 'fulfilled') syncedPlanItems = settled[2].value;
    } catch {
      // Ignore network/cloud errors; local items remain visible
    }
    setVideoScripts(scripts);
    setReviewBundles(reviews);
    setPlannedItems(syncedPlanItems);

    const latestStoredPhasing = loadExportedPhasingPlan(scopeBrandId);
    if (latestStoredPhasing && latestStoredPhasing.items.length > 0) {
      setSavedPhasingPlan(latestStoredPhasing);
    } else if (syncedPlanItems.length > 0) {
      setSavedPhasingPlan(
        buildFallbackPhasingPlanFromPlannedItems(syncedPlanItems, activeBrand?.name)
      );
    } else {
      setSavedPhasingPlan(null);
    }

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects.length, activeBrandId, authUid]);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'plan' || t === 'reviews' || t === 'kanban') {
      setViewTab(t);
    }
    const v = searchParams.get('view');
    if (v === 'phasing' || v === 'table') {
      setPlanSubView(v);
    }
  }, [searchParams]);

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
      const linkedProjectIds = new Set(
        studioDecks
          .map((d) => d.linkedProjectId)
          .filter((id): id is string => Boolean(id))
      );
      for (const p of projects) {
        if (p.status === 'archived') continue;
        if (linkedProjectIds.has(p.id)) continue;
        if (!matchesActiveBrandScope(p.brandId, activeBrandId)) continue;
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

      for (const d of studioDecks) {
        if (q && !d.title.toLowerCase().includes(q) && !d.topic.toLowerCase().includes(q)) continue;
        list.push({
          kind: 'studio',
          id: d.id,
          title: d.title,
          subtitle: `${d.slides.length} slide • ${d.aspectRatio}${d.scheduledDayLabel ? ` • ${d.scheduledDayLabel}` : ''}`,
          channelBadge: d.source === 'carousel-agent' ? 'Carousel Agent' : 'Carousel Studio',
          stage: d.pipelineStage || 'drafting',
          scheduledDate: d.scheduledDate,
          updatedAt: d.updatedAt,
          studioDeck: d,
          unresolvedComments: 0,
        });
      }
    }

    if (typeFilter !== 'project') {
      for (const v of videoScripts) {
        if (!matchesActiveBrandScope(v.brandId, activeBrandId)) continue;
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
  }, [projects, studioDecks, videoScripts, typeFilter, activeBrandId, search, reviewByProjectId]);

  const handleMoveStage = async (item: UnifiedPipelineItem, nextStage: PipelineStage) => {
    if (item.kind === 'project' && item.project) {
      await updateProjectPipeline(item.project.id, { pipelineStage: nextStage });
    } else if (item.kind === 'video' && item.video) {
      const saved = await saveVideoScript({ ...item.video, pipelineStage: nextStage });
      setVideoScripts((prev) => prev.map((x) => (x.id === saved.id ? saved : x)));
    } else if (item.kind === 'studio' && item.studioDeck) {
      const updated: StudioDeck = {
        ...item.studioDeck,
        pipelineStage: nextStage,
        updatedAt: new Date().toISOString(),
      };
      await saveStudioDeck(updated);
      setStudioDecks((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      if (item.studioDeck.linkedProjectId) {
        await updateProjectPipeline(item.studioDeck.linkedProjectId, { pipelineStage: nextStage });
      }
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
    } else if (item.kind === 'studio' && item.studioDeck) {
      const updated: StudioDeck = {
        ...item.studioDeck,
        scheduledDate: dateStr || undefined,
        pipelineStage: nextStage,
        updatedAt: new Date().toISOString(),
      };
      await saveStudioDeck(updated);
      setStudioDecks((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      if (item.studioDeck.linkedProjectId) {
        await updateProjectPipeline(item.studioDeck.linkedProjectId, {
          scheduledDate: dateStr || undefined,
          pipelineStage: nextStage,
        });
      }
    }
  };

  const handleOpenItem = (item: UnifiedPipelineItem) => {
    if (item.kind === 'studio' && item.studioDeck) {
      navigate(`/studio?deckId=${encodeURIComponent(item.studioDeck.id)}`);
      return;
    }
    if (item.kind === 'video') {
      navigate(`/reels?script=${item.id}`);
      return;
    }
    if (item.project) {
      const ch = classifyDeckChannel(item.project.platform);
      navigate(ch === 'carousel' ? `/deck/${item.project.id}` : `/text-editor/${item.project.id}`);
    }
  };

  const handleOpenInComplexEditor = async (deck: StudioDeck) => {
    setOpeningComplexId(deck.id);
    try {
      if (deck.linkedProjectId) {
        const existing = await useProjectsStore.getState().getProjectById(deck.linkedProjectId);
        if (existing) {
          navigate(`/deck/${existing.id}`);
          return;
        }
      }
      const proj = await convertStudioDeckToProject(deck, vaultItems, activeBrand);
      await useProjectsStore.getState().saveProject(proj);
      const linkedDeck: StudioDeck = {
        ...deck,
        linkedProjectId: proj.id,
        updatedAt: new Date().toISOString(),
      };
      await saveStudioDeck(linkedDeck);
      setStudioDecks((prev) => prev.map((x) => (x.id === linkedDeck.id ? linkedDeck : x)));
      navigate(`/deck/${proj.id}`);
    } catch (err) {
      pushToast({
        title: 'Gagal membuka Editor Kompleks',
        description: err instanceof Error ? err.message : 'Coba ulangi beberapa saat lagi.',
        variant: 'error',
      });
    } finally {
      setOpeningComplexId(null);
    }
  };

  const handleDownloadStudioZip = async (deck: StudioDeck) => {
    setExportingStudioId(deck.id);
    try {
      await exportAllStudioSlidesZip(deck, { customFontCss, vaultItems });
      pushToast({ title: 'Carousel ZIP berhasil diunduh', description: deck.title, variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Gagal mengunduh ZIP',
        description: err instanceof Error ? err.message : 'Coba ulangi beberapa saat lagi.',
        variant: 'error',
      });
    } finally {
      setExportingStudioId(null);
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

  const contentPlanRows = useMemo<ContentPlanRow[]>(() => {
    const q = search.trim().toLowerCase();
    const rows: ContentPlanRow[] = [];
    const linkedPlanByProjectId = new Map<string, PlannedContentItem>();
    for (const p of plannedItems) {
      if (p.linkedProjectId) {
        linkedPlanByProjectId.set(p.linkedProjectId, p);
      }
    }
    const consumedPlanIds = new Set<string>();

    for (const item of unifiedItems) {
      if (item.kind === 'project' && item.project) {
        const linkedPlan = linkedPlanByProjectId.get(item.id);
        if (linkedPlan) consumedPlanIds.add(linkedPlan.id);
        const previewUrl = item.reviewLink ? buildReviewShareUrl(item.reviewLink.shareToken) : '';
        const slideScript = item.project.slides
          .map((s, idx) => {
            const parts = [s.headline?.trim(), s.body?.trim()].filter(Boolean);
            return parts.length > 0 ? `Slide ${idx + 1}: ${parts.join(' — ')}` : '';
          })
          .filter(Boolean)
          .join('\n');
        rows.push({
          id: item.id,
          sourceKind: 'project',
          title: item.title,
          pillar: linkedPlan?.pillar || item.brandName || activeBrand?.name || 'Deck',
          format: linkedPlan?.format || item.channelBadge,
          funnel: linkedPlan?.funnel,
          scheduledDate: item.scheduledDate || linkedPlan?.scheduledDate || '',
          status: item.stage,
          previewUrl,
          notes: slideScript,
          brandId: item.brandId,
          updatedAt: item.updatedAt,
        });
      } else if (item.kind === 'studio' && item.studioDeck) {
        const slideScript = item.studioDeck.slides
          .map((s, idx) => {
            const parts = [s.headline?.trim(), s.body?.trim()].filter(Boolean);
            return parts.length > 0 ? `Slide ${idx + 1}: ${parts.join(' — ')}` : '';
          })
          .filter(Boolean)
          .join('\n');
        rows.push({
          id: item.id,
          sourceKind: 'project',
          title: item.title,
          pillar: item.channelBadge,
          format: item.channelBadge,
          scheduledDate: item.scheduledDate || '',
          status: item.stage,
          previewUrl: '',
          notes: slideScript,
          brandId: item.brandId,
          updatedAt: item.updatedAt,
        });
      } else if (item.kind === 'video' && item.video) {
        const videoScriptText = item.video.scenes
          .map((sc, idx) => {
            const line = sc.spokenAudio?.trim() || sc.onScreenText?.trim() || sc.visualShot?.trim() || '';
            return line ? `[${sc.phase || `Scene ${idx + 1}`}] ${line}` : '';
          })
          .filter(Boolean)
          .join('\n');
        rows.push({
          id: item.id,
          sourceKind: 'video',
          title: item.title,
          pillar: item.video.topic || item.brandName || 'Video',
          format: item.channelBadge,
          scheduledDate: item.scheduledDate || '',
          status: item.stage,
          previewUrl: `${window.location.origin}/reels?script=${item.id}`,
          notes: videoScriptText,
          brandId: item.brandId,
          updatedAt: item.updatedAt,
        });
      }
    }

    for (const p of plannedItems) {
      if (consumedPlanIds.has(p.id)) continue;
      if (q && !p.title.toLowerCase().includes(q) && !p.pillar.toLowerCase().includes(q)) continue;
      rows.push({
        id: p.id,
        sourceKind: 'plan',
        title: p.title,
        pillar: p.pillar,
        format: p.format,
        funnel: p.funnel,
        scheduledDate: p.scheduledDate,
        status: p.status,
        previewUrl: p.previewUrl || '',
        notes: p.notes,
        brandId: p.brandId,
        updatedAt: p.updatedAt,
      });
    }

    return rows.sort((a, b) => {
      if (a.scheduledDate && b.scheduledDate) {
        return a.scheduledDate.localeCompare(b.scheduledDate);
      }
      if (a.scheduledDate) return -1;
      if (b.scheduledDate) return 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [unifiedItems, plannedItems, search, activeBrand]);

  const handleGenerateProjectPreviewLink = async (project: Project): Promise<string> => {
    setCreatingPreviewId(project.id);
    try {
      const created = await createOrRefreshReviewLink(project, {
        allowComments: true,
      });
      await loadPipelineExtras();
      const url = buildReviewShareUrl(created.shareToken);
      pushToast({ title: 'Link preview publik dibuat', description: project.title, variant: 'success' });
      return url;
    } finally {
      setCreatingPreviewId(null);
    }
  };

  const syncRescheduledItemsToPlan = (nextPlan: ContentPhasingTimelinePlan) => {
    const scopeBrandId = activeBrandId ?? null;
    saveExportedPhasingPlan(nextPlan, scopeBrandId);
    setSavedPhasingPlan(nextPlan);

    const currentPlanItems = listPlannedContentItems(scopeBrandId);
    for (const scheduled of nextPlan.items) {
      const matched = currentPlanItems.find(
        (p) => p.phasingItemId === scheduled.id || p.id === scheduled.id
      );
      if (matched && matched.scheduledDate !== scheduled.dateIso) {
        updatePlannedContentItem(matched.id, { scheduledDate: scheduled.dateIso });
      }
    }
    setPlannedItems(listPlannedContentItems(scopeBrandId));
  };

  const handleSavedPhasingMoveItemDate = (itemId: string, targetDateIso: string) => {
    if (!savedPhasingPlan) return;
    const nextPlan = moveSavedPhasingItemDate(savedPhasingPlan, itemId, targetDateIso);
    syncRescheduledItemsToPlan(nextPlan);
  };

  const handleSavedPhasingRemoveItem = (itemId: string) => {
    if (!savedPhasingPlan) return;
    const scopeBrandId = activeBrandId ?? null;
    const nextPlan = removeSavedPhasingItem(savedPhasingPlan, itemId);
    saveExportedPhasingPlan(nextPlan, scopeBrandId);
    setSavedPhasingPlan(nextPlan.items.length > 0 ? nextPlan : null);

    const matched = plannedItems.find((p) => p.phasingItemId === itemId || p.id === itemId);
    if (matched) {
      deletePlannedContentItem(matched.id);
      setPlannedItems(listPlannedContentItems(scopeBrandId));
    }
  };

  const handleSavedPhasingChangeMonth = (year: number, month: number) => {
    if (!savedPhasingPlan) return;
    const nextPlan = rescheduleSavedPhasingPlan(savedPhasingPlan, { year, month });
    syncRescheduledItemsToPlan(nextPlan);
  };

  const handleSavedPhasingChangeStrategy = (strategy: PhasingStrategyId) => {
    if (!savedPhasingPlan) return;
    const nextPlan = rescheduleSavedPhasingPlan(savedPhasingPlan, { strategy });
    syncRescheduledItemsToPlan(nextPlan);
  };

  const handleSavedPhasingCreateScript = (item: ScheduledContentItem) => {
    const matched = plannedItems.find((p) => p.phasingItemId === item.id || p.id === item.id);
    if (matched) {
      navigate(`/create?planId=${encodeURIComponent(matched.id)}`);
      return;
    }
    navigate('/create?mode=ideation');
  };

  const resolvePhasingItemDetail = (item: ScheduledContentItem): PhasingItemContentDetail | null => {
    const normTitle = item.title.trim().toLowerCase();
    const matchedPlan = plannedItems.find(
      (p) =>
        p.phasingItemId === item.id ||
        p.id === item.id ||
        (normTitle.length > 0 && p.title.trim().toLowerCase() === normTitle)
    );

    const activeProjects = projects.filter((p) => p.status !== 'archived');
    let matchedProject = matchedPlan?.linkedProjectId
      ? activeProjects.find((p) => p.id === matchedPlan.linkedProjectId)
      : undefined;
    if (!matchedProject && normTitle.length > 0) {
      matchedProject = activeProjects.find((p) => p.title.trim().toLowerCase() === normTitle);
    }

    if (matchedProject) {
      const ch = classifyDeckChannel(matchedProject.platform);
      const slideScript = matchedProject.slides
        .map((s, idx) => {
          const parts = [s.headline?.trim(), s.body?.trim()].filter(Boolean);
          return parts.length > 0 ? `Slide ${idx + 1}\n${parts.join('\n')}` : '';
        })
        .filter(Boolean)
        .join('\n\n');
      return {
        project: matchedProject,
        scriptText: slideScript || matchedPlan?.notes || '',
        statusLabel: ch === 'carousel' ? 'Desain Carousel Jadi' : 'Script Konten Jadi',
        onOpenEditor: () =>
          navigate(
            ch === 'carousel'
              ? `/deck/${matchedProject!.id}`
              : `/text-editor/${matchedProject!.id}`
          ),
      };
    }

    const matchedVideo =
      normTitle.length > 0
        ? videoScripts.find(
            (v) =>
              v.title.trim().toLowerCase() === normTitle ||
              v.topic.trim().toLowerCase() === normTitle
          )
        : undefined;

    if (matchedVideo) {
      const videoText = matchedVideo.scenes
        .map((sc, idx) => {
          const line =
            sc.spokenAudio?.trim() || sc.onScreenText?.trim() || sc.visualShot?.trim() || '';
          return line ? `[${sc.phase || `Scene ${idx + 1}`}]\n${line}` : '';
        })
        .filter(Boolean)
        .join('\n\n');
      return {
        videoScript: matchedVideo,
        scriptText: videoText,
        statusLabel: 'Script Video Jadi',
        onOpenEditor: () => navigate(`/reels?script=${matchedVideo.id}`),
      };
    }

    if (matchedPlan?.notes?.trim()) {
      return {
        scriptText: matchedPlan.notes.trim(),
        statusLabel: 'Script Jadi',
      };
    }

    return null;
  };

  const handleExportContentPlanRowPdf = async (
    row: ContentPlanRow,
    matchedUnified?: UnifiedPipelineItem
  ) => {
    try {
      const logoDataUrl = await loadCozelPdfLogoDataUrl();
      if (matchedUnified?.kind === 'video' && matchedUnified.video) {
        exportVideoScriptToPdf(matchedUnified.video, { save: true, logoDataUrl });
      } else if (matchedUnified?.kind === 'project' && matchedUnified.project) {
        exportContentScriptToPdf(
          buildContentScriptPdfInputFromProject(matchedUnified.project, {
            pillar: row.pillar,
            funnel: row.funnel,
          }),
          { save: true, logoDataUrl }
        );
      } else if (row.notes?.trim()) {
        exportContentScriptToPdf(
          buildContentScriptPdfInputFromPlainText({
            title: row.title,
            platform: row.format,
            scriptText: row.notes,
            pillar: row.pillar,
            funnel: row.funnel,
            brandName: activeBrand?.name,
            scheduledDate: row.scheduledDate,
            stage: row.status,
          }),
          { save: true, logoDataUrl }
        );
      } else {
        pushToast({
          title: 'Script belum tersedia',
          description: 'Buat script terlebih dahulu sebelum export ke PDF.',
          variant: 'info',
        });
        return;
      }
      pushToast({
        title: 'Script PDF berhasil diunduh',
        description: row.title,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal export PDF',
        description: err instanceof Error ? err.message : 'Coba ulangi beberapa saat lagi.',
        variant: 'error',
      });
    }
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
              onClick={() => {
                setViewTab('kanban');
                setSearchParams({});
              }}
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
              onClick={() => {
                setViewTab('plan');
                setSearchParams({ tab: 'plan' });
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium cursor-pointer ${
                viewTab === 'plan'
                  ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Content Plan ({contentPlanRows.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setViewTab('reviews');
                setSearchParams({ tab: 'reviews' });
              }}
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
      {viewTab === 'kanban' || viewTab === 'plan' ? (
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

            <Badge tone="neutral" className="gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: activeBrand?.accentColor || 'var(--text-muted)' }}
              />
              {activeBrand ? `Workspace: ${activeBrand.name}` : 'Personal Workspace'}
            </Badge>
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
                        {item.kind === 'studio' && item.studioDeck?.slides[0] ? (
                          <button
                            type="button"
                            onClick={() => handleOpenItem(item)}
                            title={`Edit ${item.title} di Carousel Studio`}
                            className={`relative block w-full overflow-hidden rounded-lg border border-[var(--border-color)] bg-[var(--canvas-stage-bg)] text-left cursor-pointer ${
                              item.studioDeck.aspectRatio === '1:1' ? 'aspect-square' : 'aspect-[4/5]'
                            }`}
                          >
                            <ShadowSlideCanvas
                              deck={item.studioDeck}
                              slide={item.studioDeck.slides[0]}
                              vaultItems={vaultItems}
                              customFontCss={customFontCss}
                              interactive={false}
                              compact
                            />
                          </button>
                        ) : item.kind === 'project' &&
                          item.project &&
                          item.channelBadge === 'Carousel' &&
                          item.project.slides[0] ? (
                          <button
                            type="button"
                            onClick={() => handleOpenItem(item)}
                            title={`Buka ${item.title}`}
                            className={`relative block w-full overflow-hidden rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] text-left cursor-pointer ${
                              item.project.aspectRatio === '1:1'
                                ? 'aspect-square'
                                : item.project.aspectRatio === '9:16'
                                  ? 'aspect-[9/16]'
                                  : 'aspect-[4/5]'
                            }`}
                          >
                            <SlideCanvasPreviewImg
                              slide={item.project.slides[0]}
                              logicalWidth={item.project.width || 1080}
                              logicalHeight={item.project.height || 1350}
                              fallbackSvgUrl={
                                item.project.thumbnailDataUrl ||
                                generateProjectThumbnail(item.project) ||
                                ''
                              }
                              previewWidth={320}
                              alt={item.title}
                              className="h-full w-full object-cover"
                            />
                          </button>
                        ) : null}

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

                        {item.kind === 'studio' && item.studioDeck ? (
                          <div className="space-y-1.5 pt-0.5">
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenItem(item)}
                                className="inline-flex items-center justify-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2 py-1 text-[10.5px] font-semibold text-[var(--text-primary)] hover:opacity-90 cursor-pointer"
                              >
                                <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                                Edit Studio
                              </button>
                              <button
                                type="button"
                                disabled={openingComplexId === item.studioDeck.id}
                                onClick={() => void handleOpenInComplexEditor(item.studioDeck!)}
                                className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-1 text-[10.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 cursor-pointer"
                              >
                                {openingComplexId === item.studioDeck.id ? (
                                  <Loader2 className="h-2.5 w-2.5 shrink-0 animate-spin" />
                                ) : (
                                  <Layers className="h-2.5 w-2.5 shrink-0" />
                                )}
                                Editor Kompleks
                              </button>
                            </div>
                            <button
                              type="button"
                              disabled={exportingStudioId === item.studioDeck.id}
                              onClick={() => void handleDownloadStudioZip(item.studioDeck!)}
                              className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-1 text-[10.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 cursor-pointer"
                            >
                              {exportingStudioId === item.studioDeck.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Download className="h-3 w-3" />
                              )}
                              Download ZIP
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-1.5 pt-0.5">
                            {item.kind === 'project' && item.project ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (
                                    !useMonetizationStore
                                      .getState()
                                      .guardProFeature('client_review_preview')
                                  ) {
                                    return;
                                  }
                                  setShareProject(item.project!);
                                }}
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
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : viewTab === 'plan' ? (
        isFreeRestricted ? (
          <div className="mx-auto max-w-2xl py-8">
            <ProFeatureLockCard feature="pipeline_content_plan" />
          </div>
        ) : (
        /* Content Plan View (Table + Saved Phasing & Timeline) */
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 px-3.5 py-2.5 text-xs">
            <div className="space-y-0.5">
              <p className="font-semibold text-[var(--text-primary)]">
                Master Content Plan ({contentPlanRows.length} item)
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Gabungan jadwal Phasing &amp; Timeline, Deck Carousel, dan Script Reels beserta status produksi dan link preview publik.
              </p>
            </div>

            <div className="inline-flex rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setPlanSubView('table');
                  setSearchParams({ tab: 'plan' });
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium cursor-pointer ${
                  planSubView === 'table'
                    ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Tabel Plan
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlanSubView('phasing');
                  setSearchParams({ tab: 'plan', view: 'phasing' });
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium cursor-pointer ${
                  planSubView === 'phasing'
                    ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <CalendarRange className="h-3.5 w-3.5" />
                Phasing &amp; Timeline
                {savedPhasingPlan && savedPhasingPlan.items.length > 0 ? (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                      planSubView === 'phasing'
                        ? 'bg-white/20 text-[var(--accent-foreground)]'
                        : 'bg-[var(--surface-secondary)] text-[var(--text-primary)]'
                    }`}
                  >
                    {savedPhasingPlan.items.length}
                  </span>
                ) : null}
              </button>
            </div>
          </div>

          {planSubView === 'phasing' ? (
            <div className="min-h-[680px]">
              <ContentPhasingTimelineBoard
                plan={savedPhasingPlan}
                hideExportToPlan
                resolveItemDetail={resolvePhasingItemDetail}
                onGoToIdeation={() => navigate('/create?mode=ideation')}
                onChangeMonth={handleSavedPhasingChangeMonth}
                onChangeStrategy={handleSavedPhasingChangeStrategy}
                onMoveItemDate={handleSavedPhasingMoveItemDate}
                onRemoveItem={handleSavedPhasingRemoveItem}
                onCreateScriptFromItem={handleSavedPhasingCreateScript}
              />
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)]">
              <table className="w-full min-w-[860px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-color)] bg-[var(--surface-secondary)]/65 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="px-3 py-2.5">Tanggal Posting</th>
                    <th className="px-3 py-2.5">Pillar</th>
                    <th className="px-3 py-2.5">Ide Konten &amp; Catatan</th>
                    <th className="px-3 py-2.5">Format</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Link Preview Cozel</th>
                    <th className="px-3 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {contentPlanRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
                        Belum ada item Content Plan. Export dari tab <strong>Content Phasing &amp; Timeline</strong> atau buat deck/script baru.
                      </td>
                    </tr>
                  ) : (
                    contentPlanRows.map((row) => {
                      const matchedUnified = unifiedItems.find((u) => u.id === row.id);
                      const matchedProject =
                        row.sourceKind === 'project' ? projects.find((p) => p.id === row.id) : undefined;
                      const matchedPlan =
                        row.sourceKind === 'plan' ? plannedItems.find((p) => p.id === row.id) : undefined;
                      return (
                        <tr key={row.id} className="hover:bg-[var(--surface-secondary)]/40">
                          <td className="px-3 py-2 align-top">
                            <input
                              type="date"
                              value={row.scheduledDate}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (matchedUnified) {
                                  void handleScheduleDate(matchedUnified, val);
                                } else {
                                  updatePlannedContentItem(row.id, { scheduledDate: val });
                                  setPlannedItems(listPlannedContentItems(activeBrandId));
                                  if (savedPhasingPlan && val) {
                                    const phasingKey = matchedPlan?.phasingItemId || row.id;
                                    const nextPlan = moveSavedPhasingItemDate(
                                      savedPhasingPlan,
                                      phasingKey,
                                      val
                                    );
                                    if (nextPlan !== savedPhasingPlan) {
                                      saveExportedPhasingPlan(nextPlan, activeBrandId);
                                      setSavedPhasingPlan(nextPlan);
                                    }
                                  }
                                }
                              }}
                              className="rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
                            />
                          </td>
                          <td className="px-3 py-2 align-top">
                            <div className="space-y-1">
                              <span className="inline-block rounded-md bg-[var(--surface-secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                                {row.pillar}
                              </span>
                              {row.funnel ? (
                                <span className="block text-[10px] font-semibold text-[var(--text-muted)]">
                                  {row.funnel}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="max-w-[260px] px-3 py-2 align-top">
                            <p className="font-semibold text-[var(--text-primary)]">{row.title}</p>
                            {row.notes ? (
                              <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                                {row.notes}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-3 py-2 align-top">
                            <Badge tone="neutral">{row.format}</Badge>
                          </td>
                          <td className="px-3 py-2 align-top">
                            <select
                              value={row.status}
                              onChange={(e) => {
                                const next = e.target.value as PipelineStage;
                                if (matchedUnified) {
                                  void handleMoveStage(matchedUnified, next);
                                } else {
                                  updatePlannedContentItem(row.id, { status: next });
                                  setPlannedItems(listPlannedContentItems(activeBrandId));
                                }
                              }}
                              className="rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)]"
                            >
                              {PIPELINE_STAGES.map((st) => (
                                <option key={st.id} value={st.id}>
                                  {st.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2 align-top">
                            {row.previewUrl ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(row.previewUrl);
                                    pushToast({ title: 'Link preview disalin', variant: 'success' });
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-1 text-[10.5px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-color)] cursor-pointer"
                                >
                                  <Copy className="h-3 w-3" />
                                  Salin Link
                                </button>
                                <a
                                  href={row.previewUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                  title="Buka Preview Publik"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              </div>
                            ) : matchedProject ? (
                              <button
                                type="button"
                                disabled={creatingPreviewId === matchedProject.id}
                                onClick={() => void handleGenerateProjectPreviewLink(matchedProject)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2 py-1 text-[10.5px] font-semibold text-[var(--accent-color)] hover:opacity-90 cursor-pointer disabled:opacity-50"
                              >
                                {creatingPreviewId === matchedProject.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Link2 className="h-3 w-3" />
                                )}
                                Buat Link Publik
                              </button>
                            ) : (
                              <span className="text-[11px] text-[var(--text-muted)]">
                                Belum ada deck/script
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right align-top">
                            {matchedUnified ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleExportContentPlanRowPdf(row, matchedUnified)
                                  }
                                  title="Export Script PDF"
                                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] px-2 py-1 text-[10.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                                >
                                  <FileDown className="h-3 w-3" />
                                  PDF
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenItem(matchedUnified)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] px-2 py-1 text-[10.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                                >
                                  Buka
                                  <ExternalLink className="h-2.5 w-2.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                {row.notes?.trim() ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleExportContentPlanRowPdf(row)}
                                    title="Export Script PDF"
                                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] px-2 py-1 text-[10.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                                  >
                                    <FileDown className="h-3 w-3" />
                                    PDF
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() => navigate(`/create?planId=${encodeURIComponent(row.id)}`)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-color)] px-2.5 py-1 text-[10.5px] font-semibold text-[var(--accent-foreground)] hover:opacity-90 cursor-pointer"
                                >
                                  <Sparkles className="h-3 w-3" />
                                  Buat Script
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    deletePlannedContentItem(row.id);
                                    setPlannedItems(listPlannedContentItems(activeBrandId));
                                    if (savedPhasingPlan) {
                                      const phasingKey = matchedPlan?.phasingItemId || row.id;
                                      const nextPlan = removeSavedPhasingItem(
                                        savedPhasingPlan,
                                        phasingKey
                                      );
                                      saveExportedPhasingPlan(nextPlan, activeBrandId);
                                      setSavedPhasingPlan(
                                        nextPlan.items.length > 0 ? nextPlan : null
                                      );
                                    }
                                  }}
                                  title="Hapus dari Content Plan"
                                  className="rounded-lg p-1 text-[var(--danger-color)] hover:bg-[var(--danger-soft)] cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
        )
      ) : isFreeRestricted ? (
        <div className="mx-auto max-w-2xl py-8">
          <ProFeatureLockCard feature="pipeline_inbox_review" />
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
