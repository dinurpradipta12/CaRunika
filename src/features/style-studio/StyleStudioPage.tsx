import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileCode,
  FileSpreadsheet,
  LayoutTemplate,
  Lock,
  Pencil,
  Search,
  Sparkles,
  Trash2,
  Type,
  Wand2,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { SlideCanvasPreviewImg } from '@/components/common/SlideCanvasPreviewImg';
import { ThemeBadgeSwatch } from '@/components/common/ThemeSwatch';
import { ProFeatureLockCard } from '@/components/monetization/ProFeatureLockCard';
import { resolveCanvasDimensions } from '@/constants/dimensions';
import { BUILT_IN_TEMPLATES, resolveThemeSlideAppearance } from '@/constants/templates';
import { FontManagerPanel } from '@/features/fonts/FontManagerPanel';
import {
  CustomThemeImportModal,
  type CustomThemeModalTab,
} from '@/features/style-studio/CustomThemeImportModal';
import { buildLayoutElements } from '@/features/templates/layoutEngine';
import { ensureGoogleFontLoaded } from '@/services/fonts/fontService';
import {
  estimateCompactPayloadBytes,
  exportCustomThemeToCsv,
  exportCustomThemeToJson,
} from '@/services/themes/customThemeService';
import { useCustomThemesStore } from '@/stores/useCustomThemesStore';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { CarouselTemplate } from '@/types/domain';
import type { Slide } from '@/types/project';
import { cn } from '@/utils/cn';
import { generateSlideThumbnailSvg } from '@/utils/thumbnail';

function renderTemplateSlidePreview(
  template: CarouselTemplate,
  slideIndex: number,
  authorName: string
): { layout: string; width: number; height: number; slide: Slide; fallbackSvgUrl: string } {
  const totalSlides = Math.max(1, template.slides.length);
  const safeIdx = ((slideIndex % totalSlides) + totalSlides) % totalSlides;
  const spec = template.slides[safeIdx];
  const dims = resolveCanvasDimensions(template.aspectRatio);
  const isCustom = !template.isBuiltIn || Boolean(template.customPaletteOverride);

  const appearance =
    spec.backgroundGradientStops || spec.backgroundGradientTo
      ? {
          background: spec.background,
          backgroundGradientTo: spec.backgroundGradientTo,
          backgroundGradientStops: spec.backgroundGradientStops,
        }
      : resolveThemeSlideAppearance(template.themeStyle, spec.layout, safeIdx, template.palette, {
          customPaletteOverride: isCustom,
          gradientStops: template.gradientStops,
        });

  const slide: Slide = {
    id: `preview-${template.id}-${safeIdx}`,
    type: spec.type,
    headline: spec.headline,
    body: spec.body,
    supportingText: spec.supportingText,
    visualDirection: spec.visualDirection,
    imagePrompt: '',
    layout: spec.layout,
    ...appearance,
    elements: [],
  };

  const elements = buildLayoutElements(slide, {
    width: dims.width,
    height: dims.height,
    slideIndex: safeIdx,
    totalSlides,
    palette: template.palette,
    headingFont: template.fonts.heading,
    bodyFont: template.fonts.body,
    brandName: authorName || 'Creator',
    authorName: authorName || 'Creator',
    projectTitle: template.name,
    themeStyle: template.themeStyle,
    customPaletteOverride: isCustom,
    customVisualStyle: template.visualStyle,
  });

  const builtSlide: Slide = { ...slide, elements };
  return {
    layout: spec.layout,
    width: dims.width,
    height: dims.height,
    slide: builtSlide,
    fallbackSvgUrl: generateSlideThumbnailSvg(builtSlide, dims.width, dims.height, 360),
  };
}

interface ThemePreviewCardProps {
  template: CarouselTemplate;
  authorName: string;
  onUse: (template: CarouselTemplate, openInEditor?: boolean) => void;
  onEditCustom?: (template: CarouselTemplate) => void;
  onDeleteCustom?: (template: CarouselTemplate) => void;
}

function ThemePreviewCard({
  template,
  authorName,
  onUse,
  onEditCustom,
  onDeleteCustom,
}: ThemePreviewCardProps) {
  const [slideIndex, setSlideIndex] = useState(0);
  const [fontReadyTick, setFontReadyTick] = useState(0);
  const totalSlides = Math.max(1, template.slides.length);
  const isCustom = !template.isBuiltIn;

  useEffect(() => {
    setSlideIndex(0);
  }, [template.id]);

  useEffect(() => {
    if (!isCustom) return;
    let alive = true;
    void Promise.all([
      ensureGoogleFontLoaded(template.fonts.heading),
      ensureGoogleFontLoaded(template.fonts.body),
    ]).then(() => {
      if (alive) setFontReadyTick((t) => t + 1);
    });
    return () => {
      alive = false;
    };
  }, [isCustom, template.fonts.heading, template.fonts.body]);

  const preview = useMemo(
    () => renderTemplateSlidePreview(template, slideIndex, authorName),
    [template, slideIndex, authorName]
  );

  const goPrev = () => setSlideIndex((i) => (i - 1 + totalSlides) % totalSlides);
  const goNext = () => setSlideIndex((i) => (i + 1) % totalSlides);

  return (
    <article className="group flex flex-col overflow-hidden rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] shadow-xs transition-shadow hover:shadow-md">
      {/* Single Front Cover Preview + Interactive Slide Slider */}
      <div className="relative border-b border-[var(--border-color)] bg-[var(--surface-secondary)] p-3.5">
        <div className="relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden rounded-2xl border border-black/10 bg-black/5 shadow-xs">
          <SlideCanvasPreviewImg
            key={`${template.id}-${slideIndex}-${fontReadyTick}`}
            slide={preview.slide}
            logicalWidth={preview.width}
            logicalHeight={preview.height}
            fallbackSvgUrl={preview.fallbackSvgUrl}
            alt={`${template.name} slide ${slideIndex + 1} (${preview.layout})`}
            previewWidth={380}
            className="h-full w-full object-contain transition-opacity duration-200"
          />

          {/* Top badges */}
          {isCustom ? (
            <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-[var(--editorial-highlight)] px-2 py-0.5 text-[10px] font-semibold text-white shadow-xs">
              Privat
            </span>
          ) : null}
          <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
            {slideIndex + 1} / {totalSlides}
          </span>

          {/* Slider Arrows */}
          {totalSlides > 1 ? (
            <>
              <button
                type="button"
                aria-label={`Slide sebelumnya (${template.name})`}
                onClick={goPrev}
                className="absolute left-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border border-white/25 bg-black/55 text-white shadow-sm backdrop-blur-xs transition-all hover:bg-black/80 cursor-pointer sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={`Slide berikutnya (${template.name})`}
                onClick={goNext}
                className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border border-white/25 bg-black/55 text-white shadow-sm backdrop-blur-xs transition-all hover:bg-black/80 cursor-pointer sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </>
          ) : null}
        </div>

        {/* Bottom Slider Dots + Layout Pill */}
        <div className="mt-2.5 flex items-center justify-between gap-2 px-0.5">
          <span className="truncate text-[10px] font-medium text-[var(--text-muted)]">
            {slideIndex === 0 ? 'Cover • ' : ''}
            {preview.layout}
          </span>
          {totalSlides > 1 ? (
            <div className="flex items-center gap-1">
              {template.slides.map((s, idx) => (
                <button
                  key={`${template.id}-dot-${idx}-${s.layout}`}
                  type="button"
                  aria-label={`Lihat slide ${idx + 1}: ${s.layout}`}
                  onClick={() => setSlideIndex(idx)}
                  className={cn(
                    'h-1.5 rounded-full transition-all cursor-pointer',
                    idx === slideIndex
                      ? 'w-4 bg-[var(--accent-color)]'
                      : 'w-1.5 bg-[var(--border-color)] hover:bg-[var(--text-muted)]'
                  )}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col justify-between space-y-3 p-4">
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              <Badge tone="accent">{template.category}</Badge>
              <Badge tone="neutral">{template.aspectRatio}</Badge>
              <Badge tone="neutral">{template.fonts.heading}</Badge>
              {isCustom ? (
                <Badge tone="neutral">{estimateCompactPayloadBytes(template)} B</Badge>
              ) : null}
            </div>
            <ThemeBadgeSwatch template={template} className="h-5 w-5 shrink-0" />
          </div>
          <h2 className="mt-2 truncate text-sm font-semibold text-[var(--text-primary)]">
            {template.name}
          </h2>
          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            {template.description}
          </p>
        </div>

        {isCustom ? (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                className="flex-1"
                onClick={() => onUse(template, true)}
              >
                Edit di Editor
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onUse(template, false)}
              >
                Pakai
              </Button>
            </div>
            <div className="flex items-center justify-between gap-1">
              <Button
                size="sm"
                variant="outline"
                aria-label="Edit JSON/warna tema"
                onClick={() => onEditCustom?.(template)}
              >
                <Pencil className="h-3 w-3" />
                <span>Edit</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                aria-label="Download JSON tema"
                onClick={() =>
                  downloadTextFile(
                    `${template.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.theme.json`,
                    exportCustomThemeToJson(template),
                    'application/json'
                  )
                }
              >
                <Download className="h-3 w-3" />
                <span>JSON</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                aria-label="Download CSV tema"
                onClick={() =>
                  downloadTextFile(
                    `${template.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.theme.csv`,
                    exportCustomThemeToCsv(template),
                    'text/csv'
                  )
                }
              >
                <span>CSV</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label="Hapus tema"
                onClick={() => onDeleteCustom?.(template)}
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-500" />
              </Button>
            </div>
          </div>
        ) : (
          <Button size="sm" className="w-full" onClick={() => onUse(template, false)}>
            Use Theme
          </Button>
        )}
      </div>
    </article>
  );
}

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

type StyleTab = 'templates' | 'my-themes' | 'fonts';

function resolveTabFromSearch(searchParams: URLSearchParams): StyleTab {
  const t = searchParams.get('tab');
  if (t === 'fonts') return 'fonts';
  if (t === 'my-themes') return 'my-themes';
  return 'templates';
}

export default function StyleStudioPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const createFromTemplate = useProjectsStore((s) => s.createFromTemplate);
  const displayName = useSettingsStore((s) => s.settings.displayName);
  const customThemes = useCustomThemesStore((s) => s.customThemes);
  const loadCustomThemes = useCustomThemesStore((s) => s.loadCustomThemes);
  const deleteCustomTheme = useCustomThemesStore((s) => s.deleteCustomTheme);
  const isFreeRestricted = useMonetizationStore((s) => s.isFreeRestricted());
  const pushToast = useToastStore((s) => s.pushToast);

  const [activeTab, setActiveTab] = useState<StyleTab>(() => resolveTabFromSearch(searchParams));
  const [ratio, setRatio] = useState<'all' | '4:5' | '1:1' | '9:16'>('all');
  const [search, setSearch] = useState('');

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importModalTab, setImportModalTab] = useState<CustomThemeModalTab>('prompt');
  const [editingCustomTheme, setEditingCustomTheme] = useState<CarouselTemplate | null>(null);

  useEffect(() => {
    setActiveTab(resolveTabFromSearch(searchParams));
  }, [searchParams]);

  useEffect(() => {
    void loadCustomThemes();
  }, [loadCustomThemes]);

  const switchTab = (next: StyleTab) => {
    setActiveTab(next);
    setSearchParams({ tab: next }, { replace: true });
  };

  const activeSourceList = activeTab === 'my-themes' ? customThemes : BUILT_IN_TEMPLATES;

  const filtered = useMemo(() => {
    return activeSourceList
      .filter((t) => (ratio === 'all' ? true : t.aspectRatio === ratio))
      .filter((t) =>
        search.trim()
          ? `${t.name} ${t.category} ${t.description} ${t.fonts.heading} ${t.fonts.body}`
              .toLowerCase()
              .includes(search.toLowerCase())
          : true
      );
  }, [activeSourceList, ratio, search]);

  const handleUseTemplate = async (template: CarouselTemplate, openInEditor = false) => {
    const project = await createFromTemplate(template, null);
    navigate(openInEditor ? `/editor/${project.id}` : `/deck/${project.id}`);
  };

  const openImportModal = (tab: CustomThemeModalTab, editTarget?: CarouselTemplate | null) => {
    if (!useMonetizationStore.getState().guardProFeature('custom_themes')) return;
    setImportModalTab(tab);
    setEditingCustomTheme(editTarget || null);
    setImportModalOpen(true);
  };

  const handleDeleteCustom = async (tpl: CarouselTemplate) => {
    await deleteCustomTheme(tpl.id);
    pushToast({
      title: `Tema "${tpl.name}" dihapus`,
      variant: 'info',
    });
  };

  return (
    <div className="w-full space-y-5 px-2 py-4 sm:px-3">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--editorial-highlight)]">
            Visual Foundation
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Templates, My Themes &amp; Fonts
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {BUILT_IN_TEMPLATES.length} tema referensi Cozel siap pakai, tab khusus My Themes privat dari JSON/CSV/ekstrak gambar AI, serta kelola custom fonts.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1 text-xs">
          <button
            type="button"
            onClick={() => switchTab('templates')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 font-medium transition-colors cs-focus cursor-pointer',
              activeTab === 'templates'
                ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <LayoutTemplate className="h-3.5 w-3.5" />
            <span>Themes</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('my-themes')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 font-medium transition-colors cs-focus cursor-pointer',
              activeTab === 'my-themes'
                ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Lock className="h-3.5 w-3.5" />
            <span>My Themes</span>
            <span className="rounded-full bg-black/15 px-1.5 py-0.5 text-[10px] font-bold">
              {isFreeRestricted ? 'PRO' : customThemes.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('fonts')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 font-medium transition-colors cs-focus cursor-pointer',
              activeTab === 'fonts'
                ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Type className="h-3.5 w-3.5" />
            <span>Fonts</span>
          </button>
        </div>
      </div>

      {activeTab === 'fonts' ? (
        <section className="rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 sm:p-6">
          <FontManagerPanel />
        </section>
      ) : activeTab === 'my-themes' && isFreeRestricted ? (
        <ProFeatureLockCard feature="custom_themes" />
      ) : (
        <div className="space-y-5">
          {activeTab === 'my-themes' ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
              <div>
                <div className="flex items-center gap-2">
                  <Badge tone="accent">Privat • Hanya Milik Akunmu</Badge>
                  <span className="text-xs text-[var(--text-muted)]">
                    Tersimpan ringkas (~300 bytes/tema) di Supabase
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Ekstrak desain dari gambar memakai Prompt AI lalu paste JSON/CSV, atau klik <strong>Simpan ke My Themes</strong> langsung dari Carousel Editor.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => openImportModal('prompt')}>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Prompt AI dari Gambar</span>
                </Button>
                <Button size="sm" onClick={() => openImportModal('json')}>
                  <FileCode className="h-3.5 w-3.5" />
                  <span>Import JSON</span>
                </Button>
                <Button size="sm" variant="outline" onClick={() => openImportModal('csv')}>
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Import CSV</span>
                </Button>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  activeTab === 'my-themes'
                    ? 'Cari tema pribadimu atau font...'
                    : 'Cari tema referensi atau font...'
                }
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] py-2 pl-9 pr-3 text-sm"
              />
            </div>

            <select
              aria-label="Filter by aspect ratio"
              value={ratio}
              onChange={(e) => setRatio(e.target.value as typeof ratio)}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm"
            >
              <option value="all">All Ratios</option>
              <option value="4:5">4:5 Portrait</option>
              <option value="1:1">1:1 Square</option>
              <option value="9:16">9:16 Story</option>
            </select>
          </div>

          {activeTab === 'my-themes' && filtered.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)] p-8 text-center">
              <Wand2 className="mx-auto h-8 w-8 text-[var(--editorial-highlight)]" />
              <h2 className="mt-3 text-base font-semibold text-[var(--text-primary)]">
                Belum Ada Tema Pribadi Tersimpan
              </h2>
              <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-[var(--text-secondary)]">
                Kirim gambar desain referensi ke AI favoritmu memakai Prompt AI kami, tempel hasilnya dalam bentuk JSON atau CSV, lalu langsung edit di Carousel Editor. Tema pribadimu tidak terlihat oleh user lain.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button size="sm" onClick={() => openImportModal('prompt')}>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Mulai dari Gambar (Prompt AI)</span>
                </Button>
                <Button size="sm" variant="outline" onClick={() => openImportModal('json')}>
                  <FileCode className="h-3.5 w-3.5" />
                  <span>Upload / Paste JSON</span>
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((tpl) => (
                <ThemePreviewCard
                  key={tpl.id}
                  template={tpl}
                  authorName={displayName || 'Creator'}
                  onUse={(target, openInEditor) => void handleUseTemplate(target, openInEditor)}
                  onEditCustom={(target) => openImportModal('json', target)}
                  onDeleteCustom={(target) => void handleDeleteCustom(target)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <CustomThemeImportModal
        open={importModalOpen}
        initialTab={importModalTab}
        editingTemplate={editingCustomTheme}
        onClose={() => {
          setImportModalOpen(false);
          setEditingCustomTheme(null);
        }}
        onSaved={(saved, openInEditor) => {
          if (openInEditor) {
            void handleUseTemplate(saved, true);
          }
        }}
      />
    </div>
  );
}
