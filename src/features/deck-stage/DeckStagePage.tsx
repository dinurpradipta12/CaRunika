import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileDown,
  Grid2x2,
  ImagePlus,
  Link2,
  Loader2,
  Paintbrush,
  Pencil,
  Plus,
  RectangleHorizontal,
  Redo2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/common/Button';
import { PageSkeleton } from '@/components/common/Skeleton';
import { SlideCanvasPreviewImg } from '@/components/common/SlideCanvasPreviewImg';
import { ThemeBadgeSwatch } from '@/components/common/ThemeSwatch';
import { ModalDialog } from '@/components/modals/ModalDialog';
import { FONT_PAIRING_PRESETS } from '@/constants/fonts';
import { BUILT_IN_TEMPLATES } from '@/constants/templates';
import { ExportModal } from '@/features/export/ExportModal';
import { ClientReviewShareModal } from '@/features/pipeline/ClientReviewShareModal';
import { QualityCheckerDrawer } from '@/features/quality-checker/QualityCheckerDrawer';
import { runQualityCheck } from '@/features/quality-checker/qualityEngine';
import { LAYOUT_DEFINITIONS } from '@/features/templates/layoutEngine';
import {
  buildContentScriptPdfInputFromProject,
  exportContentScriptToPdf,
} from '@/services/export/contentScriptPdfExporter';
import { executeExport } from '@/services/export/exportEngine';
import { loadCozelPdfLogoDataUrl } from '@/services/export/pdfBrandLogo';
import { FREE_TIER_LIMITS } from '@/services/monetization/monetizationService';
import { getAllAvailableFonts, hydrateUploadedFonts } from '@/services/fonts/fontService';
import { extractCustomThemeFromProject } from '@/services/themes/customThemeService';
import { useCustomThemesStore } from '@/stores/useCustomThemesStore';
import { useEditorStore } from '@/stores/useEditorStore';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { FontRecord } from '@/types/domain';
import type {
  AspectRatioKey,
  BrandLogoPlacement,
  FooterBrandingAlign,
  LayoutId,
  Slide,
  TextSlideElement,
} from '@/types/project';
import { cn } from '@/utils/cn';
import { compressImageFile, readBrandLogoFile } from '@/utils/imageUtils';
import { generateSlideThumbnailSvg } from '@/utils/thumbnail';

function QuickTextModal({
  slideIndex,
  slide,
  open,
  onClose,
  onSave,
}: {
  slideIndex: number;
  slide: Slide | null;
  open: boolean;
  onClose: () => void;
  onSave: (patch: { headline: string; body: string; supportingText: string }) => void;
}) {
  const [headline, setHeadline] = useState(slide?.headline || '');
  const [body, setBody] = useState(slide?.body || '');
  const [supportingText, setSupportingText] = useState(slide?.supportingText || '');

  useEffect(() => {
    if (slide && open) {
      setHeadline(slide.headline);
      setBody(slide.body);
      setSupportingText(slide.supportingText);
    }
  }, [slide, open]);

  if (!slide) return null;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={`Edit Teks Slide ${slideIndex + 1}`}
      description="Ubah teks slide lalu klik Terapkan — layout dan ukuran font otomatis disesuaikan."
      maxWidthClass="w-full max-w-lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button
            onClick={() => {
              onSave({ headline, body, supportingText });
              onClose();
            }}
          >
            Terapkan ke Slide
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <label className="block text-xs font-medium text-[var(--text-secondary)]">
          {slideIndex === 0 ? 'Hook (Slide 1)' : 'Headline'}
          <input
            type="text"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm text-[var(--text-primary)]"
          />
        </label>
        <label className="block text-xs font-medium text-[var(--text-secondary)]">
          Subheadline
          <input
            type="text"
            value={supportingText}
            onChange={(e) => setSupportingText(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
          />
        </label>
        <label className="block text-xs font-medium text-[var(--text-secondary)]">
          {slideIndex === 0 ? 'Body Tambahan (Opsional)' : 'Body'}
          <textarea
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs leading-relaxed text-[var(--text-primary)]"
          />
        </label>
      </div>
    </ModalDialog>
  );
}

export default function DeckStagePage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();

  const getProjectById = useProjectsStore((s) => s.getProjectById);
  const saveStatus = useProjectsStore((s) => s.saveStatus);
  const pushToast = useToastStore((s) => s.pushToast);

  const project = useEditorStore((s) => s.project);
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex);
  const history = useEditorStore((s) => s.history);
  const setProjectSession = useEditorStore((s) => s.setProjectSession);
  const flushSave = useEditorStore((s) => s.flushSave);
  const setActiveSlideIndex = useEditorStore((s) => s.setActiveSlideIndex);
  const updateProjectTitle = useEditorStore((s) => s.updateProjectTitle);
  const addSlide = useEditorStore((s) => s.addSlide);
  const duplicateSlide = useEditorStore((s) => s.duplicateSlide);
  const deleteSlide = useEditorStore((s) => s.deleteSlide);
  const reorderSlides = useEditorStore((s) => s.reorderSlides);
  const applyTemplateStyleToDeck = useEditorStore((s) => s.applyTemplateStyleToDeck);
  const applyFontPairingToDeck = useEditorStore((s) => s.applyFontPairingToDeck);
  const changeDeckAspectRatio = useEditorStore((s) => s.changeDeckAspectRatio);
  const updateDeckBranding = useEditorStore((s) => s.updateDeckBranding);
  const updateSlideCopyAndRelayout = useEditorStore((s) => s.updateSlideCopyAndRelayout);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [viewMode, setViewMode] = useState<'filmstrip' | 'grid'>('filmstrip');
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [qualityOpen, setQualityOpen] = useState(false);
  const [reviewShareOpen, setReviewShareOpen] = useState(false);
  const [editingSlideIdx, setEditingSlideIdx] = useState<number | null>(null);
  const [quickExporting, setQuickExporting] = useState<'zip' | 'pdf' | null>(null);
  const [uploadedFonts, setUploadedFonts] = useState<FontRecord[]>([]);
  const [liveStatusText, setLiveStatusText] = useState('');
  const customThemes = useCustomThemesStore((s) => s.customThemes);
  const saveCustomTheme = useCustomThemesStore((s) => s.saveCustomTheme);
  const loadCustomThemes = useCustomThemesStore((s) => s.loadCustomThemes);
  const isFreeRestricted = useMonetizationStore((s) => s.isFreeRestricted());
  const [savingThemePromptOpen, setSavingThemePromptOpen] = useState(false);
  const [savingThemeName, setSavingThemeName] = useState('');
  const [savingCustomTheme, setSavingCustomTheme] = useState(false);
  const footerFocusSnapshotRef = useRef(false);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const prevBtnRef = useRef<HTMLButtonElement | null>(null);
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const pendingScrollTargetRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);

    void loadCustomThemes();
    void hydrateUploadedFonts().then(async () => {
      const fonts = await getAllAvailableFonts(false);
      if (active) setUploadedFonts(fonts.filter((f) => f.category === 'Uploaded'));
      if (!projectId) {
        if (active) {
          setNotFound(true);
          setLoading(false);
        }
        return;
      }
      const found = await getProjectById(projectId);
      if (!active) return;
      if (!found) {
        setNotFound(true);
      } else {
        setProjectSession(found);
      }
      setLoading(false);
    });

    return () => {
      active = false;
      void useEditorStore.getState().flushSave();
    };
  }, [projectId, getProjectById, setProjectSession]);

  // Keep horizontal filmstrip snap synced with scrollend / scroll fallback
  useEffect(() => {
    const track = trackRef.current;
    if (!track || viewMode !== 'filmstrip' || !project) return;

    const findNearestIndex = (): number => {
      const center = track.scrollLeft + track.clientWidth / 2;
      let bestIdx = 0;
      let bestDist = Infinity;
      slideRefs.current.forEach((el, idx) => {
        if (!el) return;
        const elCenter = el.offsetLeft + el.offsetWidth / 2;
        const d = Math.abs(elCenter - center);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      });
      return bestIdx;
    };

    const handleSettled = () => {
      const target = pendingScrollTargetRef.current;
      pendingScrollTargetRef.current = null;
      const settled = target ?? findNearestIndex();
      setActiveSlideIndex(settled);
      setLiveStatusText(`Slide ${settled + 1} dari ${project.slides.length}`);
    };

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const supportsScrollEnd = 'onscrollend' in window;
    const onScroll = () => {
      if (pendingScrollTargetRef.current !== null) return;
      if (!supportsScrollEnd) {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(handleSettled, 140);
      }
    };

    if (supportsScrollEnd) {
      track.addEventListener('scrollend', handleSettled);
    }
    track.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      if (supportsScrollEnd) track.removeEventListener('scrollend', handleSettled);
      track.removeEventListener('scroll', onScroll);
    };
  }, [viewMode, project, setActiveSlideIndex]);

  const scrollToSlide = (targetIndex: number) => {
    if (!project) return;
    const total = project.slides.length;
    const wrapped =
      total >= 3
        ? (targetIndex + total) % total
        : Math.max(0, Math.min(total - 1, targetIndex));

    pendingScrollTargetRef.current = wrapped;
    setActiveSlideIndex(wrapped);
    setLiveStatusText(`Slide ${wrapped + 1} dari ${total}`);

    if (total === 2) {
      if (wrapped === 0 && document.activeElement === prevBtnRef.current) {
        nextBtnRef.current?.focus();
      } else if (wrapped === 1 && document.activeElement === nextBtnRef.current) {
        prevBtnRef.current?.focus();
      }
    }

    const track = trackRef.current;
    const slideEl = slideRefs.current[wrapped];
    if (track && slideEl) {
      const targetLeft = slideEl.offsetLeft - Math.max(0, (track.clientWidth - slideEl.offsetWidth) / 2);
      track.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }
  };

  if (loading) return <PageSkeleton />;

  if (notFound || !project) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20 text-center space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Deck tidak ditemukan</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Project ini mungkin sudah dihapus atau belum tersimpan.
        </p>
        <div className="flex justify-center gap-2">
          <Button onClick={() => navigate('/')}>Kembali ke Create</Button>
          <Button variant="outline" onClick={() => navigate('/decks')}>
            Lihat Semua Decks
          </Button>
        </div>
      </div>
    );
  }

  const qualityReport = runQualityCheck(project);
  const issueCount = qualityReport.issues.length;
  const activeHeadEl = project.slides[0]?.elements.find(
    (e): e is TextSlideElement => e.role === 'headline'
  );
  const activeBodyEl = project.slides[0]?.elements.find(
    (e): e is TextSlideElement => e.role === 'body'
  );
  const matchedFontPreset = FONT_PAIRING_PRESETS.find(
    (p) =>
      p.headingFont === activeHeadEl?.fontFamily && p.bodyFont === activeBodyEl?.fontFamily
  );

  const handleUploadSlidePhoto = async (slideIdx: number, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 1600, 0.88);
      const currentLayout = project.slides[slideIdx]?.layout;
      updateSlideCopyAndRelayout(slideIdx, {
        imageSrc: compressed.dataUrl,
        layout: currentLayout === 'full-image' ? 'full-image' : 'image-text',
      });
      pushToast({ title: `Foto Slide ${slideIdx + 1} diperbarui`, variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Gagal memuat foto',
        description: err instanceof Error ? err.message : 'Format gambar tidak didukung',
        variant: 'error',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadBrandLogo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsedLogo = await readBrandLogoFile(file, 640);
      updateDeckBranding({
        showLogo: true,
        logoDataUrl: parsedLogo.dataUrl,
        logoWidth: parsedLogo.width,
        logoHeight: parsedLogo.height,
        logoPlacement: project.deckBranding?.logoPlacement || 'top-right',
      });
      pushToast({ title: 'Logo disinkronkan ke semua slide', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Gagal memuat logo',
        description: err instanceof Error ? err.message : 'Format file tidak didukung',
        variant: 'error',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleQuickDownload = async (format: 'zip' | 'pdf') => {
    setQuickExporting(format);
    try {
      await flushSave();
      const res = await executeExport({
        project,
        slideIndices: project.slides.map((_, idx) => idx),
        format,
        targetWidth: project.width,
        targetHeight: project.height,
        jpgQuality: 0.92,
        zipImageFormat: 'png',
        includeProjectJsonInZip: true,
        filenamePrefix: project.title,
      });
      if (res.success) {
        pushToast({
          title: `${format.toUpperCase()} siap digunakan`,
          description: res.outputFilename,
          variant: 'success',
        });
      }
    } finally {
      setQuickExporting(null);
    }
  };

  const renderSlideCard = (slide: Slide, idx: number, inFilmstrip: boolean) => {
    const isActive = idx === activeSlideIndex;
    const hasMediaPhoto = slide.elements.some((el) => el.type === 'image' && el.role === 'media');
    const previewUrl = generateSlideThumbnailSvg(slide, project.width, project.height, 540);
    return (
      <div
        key={slide.id}
        ref={(el) => {
          slideRefs.current[idx] = el;
        }}
        role={inFilmstrip ? 'group' : undefined}
        aria-roledescription={inFilmstrip ? 'slide' : undefined}
        aria-label={inFilmstrip ? `${idx + 1} of ${project.slides.length}` : undefined}
        onClick={() => setActiveSlideIndex(idx)}
        className={cn(
          'flex flex-col rounded-3xl border bg-[var(--surface-primary)] p-3.5 transition-all',
          inFilmstrip ? 'cs-deck-slide w-[300px] sm:w-[340px]' : 'w-full',
          isActive
            ? 'border-[var(--accent-color)] ring-2 ring-[var(--accent-color)]/15 shadow-md'
            : 'border-[var(--border-color)] hover:border-[var(--text-muted)]'
        )}
      >
        {/* Crisp Slide Canvas Preview */}
        <div className="relative overflow-hidden rounded-2xl border border-[var(--border-color)] bg-white">
          <SlideCanvasPreviewImg
            slide={slide}
            logicalWidth={project.width}
            logicalHeight={project.height}
            fallbackSvgUrl={previewUrl}
            previewWidth={540}
            eager={!inFilmstrip || Math.abs(idx - activeSlideIndex) <= 2}
            alt={`Slide ${idx + 1}: ${slide.headline}`}
            className="block h-auto w-full select-none"
            draggable={false}
          />
          <div className="pointer-events-none absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-0.5 text-[10px] font-semibold text-white">
            <span>{String(idx + 1).padStart(2, '0')}</span>
            <span>•</span>
            <span>{slide.layout}</span>
          </div>
        </div>

        {/* Micro Toolbar per Slide */}
        <div className="mt-3 space-y-2.5">
          <div className="flex items-center gap-1.5">
            <select
              aria-label={`Slide ${idx + 1} layout`}
              value={slide.layout}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) =>
                updateSlideCopyAndRelayout(idx, { layout: e.target.value as LayoutId })
              }
              className="min-w-0 flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)]"
            >
              {LAYOUT_DEFINITIONS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>

            <input
              type="color"
              aria-label={`Slide ${idx + 1} background`}
              value={slide.background || '#FFFFFF'}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) =>
                updateSlideCopyAndRelayout(idx, { background: e.target.value.toUpperCase() })
              }
              title="Ubah warna latar slide"
              className="h-8 w-8 shrink-0 cursor-pointer rounded-xl border border-[var(--border-color)] bg-transparent p-0.5"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingSlideIdx(idx);
                }}
                className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
              >
                <Pencil className="h-3 w-3" />
                <span>Teks</span>
              </button>

              <label
                onClick={(e) => e.stopPropagation()}
                className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
              >
                <ImagePlus className="h-3 w-3" />
                <span>{hasMediaPhoto ? 'Ganti Foto' : 'Foto'}</span>
                <input
                  type="file"
                  accept="image/*"
                  aria-label={`Upload photo for slide ${idx + 1}`}
                  className="sr-only"
                  onChange={(e) => void handleUploadSlidePhoto(idx, e)}
                />
              </label>

              {hasMediaPhoto ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateSlideCopyAndRelayout(idx, { removeImage: true });
                    pushToast({ title: `Foto Slide ${idx + 1} dihapus`, variant: 'info' });
                  }}
                  className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-1 text-[11px] font-medium text-[var(--danger-color)] hover:bg-[var(--danger-soft)] cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Hapus Foto</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/editor/${project.id}?slide=${idx}`);
                }}
                className="inline-flex min-h-7 items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
              >
                <Paintbrush className="h-3 w-3" />
                <span>Edit Canvas</span>
              </button>
            </div>

            <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                aria-label={`Move slide ${idx + 1} left`}
                disabled={idx === 0}
                onClick={() => reorderSlides(idx, idx - 1)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] disabled:opacity-30 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Move slide ${idx + 1} right`}
                disabled={idx === project.slides.length - 1}
                onClick={() => reorderSlides(idx, idx + 1)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Duplicate slide ${idx + 1}`}
                onClick={() => duplicateSlide(idx)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Delete slide ${idx + 1}`}
                disabled={project.slides.length <= 1}
                onClick={() => deleteSlide(idx)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--danger-color)] disabled:opacity-30 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full space-y-5 px-2 py-4 pb-28 sm:px-3">
      {/* Studio Sub-Header */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to="/"
            className="inline-flex min-h-8 items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cs-focus"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Create</span>
          </Link>

          <div className="min-w-0">
            {editingTitle ? (
              <input
                type="text"
                autoFocus
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onBlur={() => {
                  updateProjectTitle(draftTitle.trim() || project.title);
                  setEditingTitle(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    updateProjectTitle(draftTitle.trim() || project.title);
                    setEditingTitle(false);
                  } else if (e.key === 'Escape') {
                    setEditingTitle(false);
                  }
                }}
                className="w-60 rounded-lg border border-[var(--accent-color)] bg-[var(--input-background)] px-2.5 py-1 text-sm font-semibold"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDraftTitle(project.title);
                  setEditingTitle(true);
                }}
                className="max-w-[260px] sm:max-w-sm truncate text-left text-base font-semibold text-[var(--text-primary)] hover:underline cursor-pointer"
              >
                {project.title}
              </button>
            )}
            <p className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
              <span>{project.slides.length} Slides</span>
              <span>•</span>
              <span>{project.aspectRatio}</span>
              <span>•</span>
              <span className="inline-flex items-center gap-1 text-[var(--success-color)]">
                <Check className="h-3 w-3" />
                {saveStatus === 'saving' ? 'Saving...' : 'Saved'}
              </span>
            </p>
          </div>
        </div>

        {/* View Toggle */}
        <div className="inline-flex items-center rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1 text-xs">
          <button
            type="button"
            onClick={() => setViewMode('filmstrip')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium cursor-pointer',
              viewMode === 'filmstrip'
                ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                : 'text-[var(--text-secondary)]'
            )}
          >
            <RectangleHorizontal className="h-3.5 w-3.5" />
            <span>Filmstrip</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium cursor-pointer',
              viewMode === 'grid'
                ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                : 'text-[var(--text-secondary)]'
            )}
          >
            <Grid2x2 className="h-3.5 w-3.5" />
            <span>Grid</span>
          </button>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            aria-label="Undo"
            disabled={history.past.length === 0}
            onClick={undo}
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Redo"
            disabled={history.future.length === 0}
            onClick={redo}
          >
            <Redo2 className="h-4 w-4" />
          </Button>

          <Button size="sm" variant="outline" onClick={() => setQualityOpen(true)}>
            <ShieldCheck
              className={cn(
                'h-4 w-4',
                qualityReport.status === 'Critical Issue'
                  ? 'text-[var(--danger-color)]'
                  : qualityReport.status === 'Needs Attention'
                    ? 'text-[var(--warning-color)]'
                    : 'text-[var(--success-color)]'
              )}
            />
            <span>{issueCount === 0 ? 'Siap Export' : `Quality (${issueCount})`}</span>
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate(`/editor/${project.id}?slide=${activeSlideIndex}`)}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Fine-Tune di Editor</span>
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (!useMonetizationStore.getState().guardProFeature('client_review_preview')) {
                return;
              }
              setReviewShareOpen(true);
            }}
          >
            <Link2 className="h-3.5 w-3.5" />
            <span>Review Klien</span>
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void loadCozelPdfLogoDataUrl().then((logoDataUrl) => {
                exportContentScriptToPdf(buildContentScriptPdfInputFromProject(project), {
                  save: true,
                  logoDataUrl,
                });
                pushToast({
                  title: 'Script PDF berhasil diunduh',
                  description: project.title,
                  variant: 'success',
                });
              });
            }}
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>Script PDF</span>
          </Button>

          <Button size="sm" onClick={() => setExportOpen(true)}>
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
          </Button>
        </div>
      </section>

      {/* Deck-Wide Quick Style, Footer Branding & Logo Bar */}
      <section className="space-y-2.5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Deck Theme:
            </span>
            {!isFreeRestricted &&
              customThemes.map((tpl) => {
                const active = project.templateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplateStyleToDeck(tpl)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors cs-focus cursor-pointer',
                      active
                        ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                        : 'border-[var(--editorial-highlight)]/45 bg-[var(--surface-secondary)] text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]'
                    )}
                  >
                    <ThemeBadgeSwatch template={tpl} className="h-3.5 w-3.5" />
                    <span>{tpl.name}</span>
                  </button>
                );
              })}
            {BUILT_IN_TEMPLATES.map((tpl, tplIdx) => {
              const active =
                project.themeStyle ? project.themeStyle === tpl.themeStyle : project.templateId === tpl.id;
              const lockedTheme =
                tplIdx >= FREE_TIER_LIMITS.maxCarouselThemes &&
                useMonetizationStore.getState().isFreeRestricted();
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    if (lockedTheme) {
                      useMonetizationStore.getState().guardProFeature('carousel_themes');
                      return;
                    }
                    applyTemplateStyleToDeck(tpl);
                  }}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors cs-focus cursor-pointer',
                    lockedTheme && 'opacity-65',
                    active
                      ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                      : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
                  )}
                >
                  <ThemeBadgeSwatch template={tpl} className="h-3.5 w-3.5" />
                  <span>
                    {tpl.name} {lockedTheme ? '🔒' : ''}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                if (!useMonetizationStore.getState().guardProFeature('custom_themes')) return;
                setSavingThemeName(`${project.title || 'My'} Theme`);
                setSavingThemePromptOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--editorial-highlight)] px-2.5 py-1 text-xs font-medium text-[var(--editorial-highlight)] hover:bg-[var(--accent-soft)]/40 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              <span>Simpan ke My Themes {isFreeRestricted ? '🔒' : ''}</span>
            </button>
          </div>
          {savingThemePromptOpen ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3 py-2">
              <input
                type="text"
                value={savingThemeName}
                onChange={(e) => setSavingThemeName(e.target.value)}
                placeholder="Nama tema privat..."
                className="min-w-[180px] rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1 text-xs"
              />
              <Button
                size="sm"
                disabled={savingCustomTheme}
                onClick={async () => {
                  setSavingCustomTheme(true);
                  try {
                    const extracted = extractCustomThemeFromProject(project, {
                      name: savingThemeName.trim() || `${project.title || 'Custom'} Theme`,
                    });
                    const res = await saveCustomTheme(extracted);
                    setSavingThemePromptOpen(false);
                    pushToast({
                      title: `Tema "${res.template.name}" disimpan ke My Themes`,
                      description: res.cloudSynced
                        ? `Privat per akun & tersinkronisasi (${res.compactBytes} bytes).`
                        : `Tersimpan lokal (${res.compactBytes} bytes).`,
                      variant: 'success',
                    });
                  } finally {
                    setSavingCustomTheme(false);
                  }
                }}
              >
                Simpan Tema
              </Button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Deck font pairing"
              value={matchedFontPreset?.id || ''}
              onChange={(e) => {
                const val = e.target.value;
                const preset = FONT_PAIRING_PRESETS.find((p) => p.id === val);
                if (preset) {
                  applyFontPairingToDeck(preset.headingFont, preset.bodyFont);
                  return;
                }
                if (val.startsWith('uploaded:')) {
                  const fam = val.slice('uploaded:'.length);
                  applyFontPairingToDeck(fam, activeBodyEl?.fontFamily || 'Plus Jakarta Sans');
                }
              }}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            >
              <option value="">Font: Custom / Mix</option>
              {FONT_PAIRING_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.headingFont})
                </option>
              ))}
              {uploadedFonts.map((f) => (
                <option key={f.id} value={`uploaded:${f.family}`}>
                  Uploaded: {f.family}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5 text-xs">
              {(['4:5', '1:1', '9:16'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => changeDeckAspectRatio(r as AspectRatioKey)}
                  className={cn(
                    'rounded-lg px-2.5 py-1 font-medium cursor-pointer',
                    project.aspectRatio === r
                      ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-muted)]'
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Branding Alignment & Synced Brand Logo Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-color)] pt-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Footer:
            </span>
            <input
              type="text"
              aria-label="Footer branding text"
              value={project.deckBranding?.footerText || ''}
              onFocus={() => {
                footerFocusSnapshotRef.current = false;
              }}
              onBlur={() => {
                footerFocusSnapshotRef.current = false;
              }}
              onChange={(e) => {
                const shouldRecord = !footerFocusSnapshotRef.current;
                footerFocusSnapshotRef.current = true;
                updateDeckBranding(
                  { footerText: e.target.value },
                  { recordHistory: shouldRecord }
                );
              }}
              placeholder="Teks footer (@brand / nama)..."
              className="w-52 sm:w-64 rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] cs-focus"
            />
            <div
              role="group"
              aria-label="Footer branding alignment"
              className="inline-flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5 text-xs"
            >
              {(
                [
                  { id: 'left', label: 'Kiri', Icon: AlignLeft },
                  { id: 'center', label: 'Tengah', Icon: AlignCenter },
                  { id: 'right', label: 'Kanan', Icon: AlignRight },
                ] as Array<{ id: FooterBrandingAlign; label: string; Icon: typeof AlignLeft }>
              ).map(({ id, label, Icon }) => {
                const activeAlign = (project.deckBranding?.footerAlign || 'left') === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={activeAlign}
                    onClick={() => updateDeckBranding({ footerAlign: id })}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium transition-colors cs-focus cursor-pointer',
                      activeAlign
                        ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-xs font-semibold'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Logo:
            </span>
            <label className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer cs-focus">
              {project.deckBranding?.logoDataUrl ? (
                <img
                  src={project.deckBranding.logoDataUrl}
                  alt="Preview logo"
                  className="h-4 w-auto max-w-[36px] rounded-xs object-contain"
                />
              ) : (
                <Upload className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              )}
              <span>{project.deckBranding?.logoDataUrl ? 'Ganti Logo' : 'Upload Logo'}</span>
              <input
                type="file"
                accept="image/*"
                aria-label="Upload brand logo"
                className="sr-only"
                onChange={(e) => void handleUploadBrandLogo(e)}
              />
            </label>

            <label className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(project.deckBranding?.showLogo && project.deckBranding?.logoDataUrl)}
                onChange={(e) => {
                  const checked = e.target.checked;
                  const fallbackLogo = project.deckBranding?.logoDataUrl || project.brandSnapshot?.logoDataUrl;
                  updateDeckBranding({
                    showLogo: checked,
                    ...(checked && fallbackLogo ? { logoDataUrl: fallbackLogo } : {}),
                  });
                }}
              />
              <span>Logo Brand</span>
            </label>

            {project.deckBranding?.showLogo && project.deckBranding?.logoDataUrl ? (
              <>
                <select
                  aria-label="Brand logo placement"
                  value={project.deckBranding?.logoPlacement || 'top-right'}
                  onChange={(e) =>
                    updateDeckBranding({ logoPlacement: e.target.value as BrandLogoPlacement })
                  }
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] cs-focus"
                >
                  <option value="top-right">Atas Kanan</option>
                  <option value="top-center">Atas Tengah</option>
                  <option value="top-left">Atas Kiri</option>
                  <option value="footer">Footer</option>
                </select>

                <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-1 text-xs text-[var(--text-secondary)]">
                  <span>Ukuran</span>
                  <input
                    type="range"
                    min={48}
                    max={280}
                    step={8}
                    value={project.deckBranding?.logoWidth || 140}
                    onChange={(e) => {
                      const w = Number(e.target.value);
                      const ratio =
                        project.deckBranding?.logoWidth && project.deckBranding?.logoHeight
                          ? project.deckBranding.logoHeight / project.deckBranding.logoWidth
                          : 0.35;
                      updateDeckBranding({
                        logoWidth: w,
                        logoHeight: Math.max(24, Math.round(w * ratio)),
                      });
                    }}
                    className="w-20"
                  />
                  <span className="w-10 text-right font-medium text-[var(--text-primary)]">
                    {project.deckBranding?.logoWidth || 140}px
                  </span>
                </label>
              </>
            ) : null}

            {project.deckBranding?.logoDataUrl ? (
              <button
                type="button"
                aria-label="Remove brand logo"
                onClick={() => {
                  updateDeckBranding({
                    logoDataUrl: undefined,
                    logoWidth: undefined,
                    logoHeight: undefined,
                  });
                  pushToast({ title: 'Logo brand dihapus dari semua slide', variant: 'info' });
                }}
                className="inline-flex min-h-8 items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-1 text-xs font-medium text-[var(--danger-color)] hover:bg-[var(--danger-soft)] cursor-pointer cs-focus"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus</span>
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {/* Main Showcase: Horizontal Carousel Filmstrip vs Grid */}
      {viewMode === 'filmstrip' ? (
        <section
          aria-roledescription="carousel"
          aria-label="Carousel slides preview"
          className="space-y-4"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Slide {activeSlideIndex + 1} dari {project.slides.length} — klik kartu untuk memilih atau geser ke samping
            </p>
            <div className="flex items-center gap-1.5">
              <Button
                ref={prevBtnRef}
                size="xs"
                variant="outline"
                disabled={project.slides.length < 2 || (project.slides.length === 2 && activeSlideIndex === 0)}
                onClick={() => scrollToSlide(activeSlideIndex - 1)}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous slide
              </Button>
              <Button
                ref={nextBtnRef}
                size="xs"
                variant="outline"
                disabled={
                  project.slides.length < 2 ||
                  (project.slides.length === 2 && activeSlideIndex === project.slides.length - 1)
                }
                onClick={() => scrollToSlide(activeSlideIndex + 1)}
              >
                Next slide
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <div
            ref={trackRef}
            tabIndex={0}
            role="group"
            aria-label="Slides"
            className="cs-scroller cs-deck-track gap-5 pb-3"
          >
            {project.slides.map((slide, idx) => renderSlideCard(slide, idx, true))}
          </div>

          <p className="sr-only" role="status" aria-live="polite">
            {liveStatusText}
          </p>

          <nav aria-label="Choose a slide" className="flex flex-wrap items-center justify-center gap-1.5">
            {project.slides.map((s, idx) => {
              const current = idx === activeSlideIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Go to slide ${idx + 1}`}
                  aria-current={current ? 'true' : undefined}
                  onClick={() => scrollToSlide(idx)}
                  className={cn(
                    'flex min-h-6 min-w-6 items-center justify-center p-1.5 cs-focus cursor-pointer'
                  )}
                >
                  <span
                    className={cn(
                      'block rounded-full transition-all',
                      current
                        ? 'h-2.5 w-7 bg-[var(--accent-color)] ring-2 ring-[var(--accent-color)]/25'
                        : 'h-2.5 w-2.5 bg-[var(--border-color)] hover:bg-[var(--text-muted)]'
                    )}
                  />
                </button>
              );
            })}
          </nav>
        </section>
      ) : (
        <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {project.slides.map((slide, idx) => renderSlideCard(slide, idx, false))}
        </section>
      )}

      {/* Floating Bottom Action Dock */}
      <div className="fixed inset-x-0 bottom-4 z-20 mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)]/95 px-4 py-2 shadow-lg backdrop-blur-md">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {project.slides.length} slides
          </span>
          <Button size="xs" variant="outline" onClick={() => addSlide(activeSlideIndex)}>
            <Plus className="h-3.5 w-3.5" />
            Add Slide
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={quickExporting !== null}
            onClick={() => void handleQuickDownload('pdf')}
          >
            {quickExporting === 'pdf' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            <span>Export PDF</span>
          </Button>

          <Button
            size="sm"
            disabled={quickExporting !== null}
            onClick={() => void handleQuickDownload('zip')}
          >
            {quickExporting === 'zip' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>Download ZIP</span>
          </Button>

          <Button size="sm" variant="outline" onClick={() => setExportOpen(true)}>
            <span>Options</span>
          </Button>
        </div>
      </div>

      <QuickTextModal
        slideIndex={editingSlideIdx ?? 0}
        slide={editingSlideIdx !== null ? project.slides[editingSlideIdx] || null : null}
        open={editingSlideIdx !== null}
        onClose={() => setEditingSlideIdx(null)}
        onSave={(patch) => {
          if (editingSlideIdx !== null) {
            updateSlideCopyAndRelayout(editingSlideIdx, patch);
            pushToast({ title: `Slide ${editingSlideIdx + 1} diperbarui`, variant: 'success' });
          }
        }}
      />

      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />

      <QualityCheckerDrawer
        open={qualityOpen}
        onClose={() => setQualityOpen(false)}
        onOpenExport={() => setExportOpen(true)}
      />

      <ClientReviewShareModal
        project={project}
        open={reviewShareOpen}
        onClose={() => setReviewShareOpen(false)}
      />
    </div>
  );
}
