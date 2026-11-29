import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { LayoutTemplate, Search, Type } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ThemeBadgeSwatch } from '@/components/common/ThemeSwatch';
import { resolveCanvasDimensions } from '@/constants/dimensions';
import { BUILT_IN_TEMPLATES, resolveThemeSlideAppearance } from '@/constants/templates';
import { FontManagerPanel } from '@/features/fonts/FontManagerPanel';
import { buildLayoutElements } from '@/features/templates/layoutEngine';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import type { CarouselTemplate } from '@/types/domain';
import { cn } from '@/utils/cn';
import { generateSlideThumbnailSvg } from '@/utils/thumbnail';

function renderTemplateStoryboardPreviews(
  template: CarouselTemplate,
  authorName: string
): Array<{ key: string; layout: string; dataUrl: string }> {
  const dims = resolveCanvasDimensions(template.aspectRatio);
  return template.slides.slice(0, 4).map((spec, idx) => {
    const appearance =
      spec.backgroundGradientStops || spec.backgroundGradientTo
        ? {
            background: spec.background,
            backgroundGradientTo: spec.backgroundGradientTo,
            backgroundGradientStops: spec.backgroundGradientStops,
          }
        : resolveThemeSlideAppearance(template.themeStyle, spec.layout, idx, template.palette);
    const slide = {
      id: `preview-${template.id}-${idx}`,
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
      slideIndex: idx,
      totalSlides: template.slides.length,
      palette: template.palette,
      headingFont: template.fonts.heading,
      bodyFont: template.fonts.body,
      brandName: authorName || 'Creator',
      authorName: authorName || 'Creator',
      projectTitle: template.name,
      themeStyle: template.themeStyle,
    });
    return {
      key: `${template.id}-${idx}`,
      layout: spec.layout,
      dataUrl: generateSlideThumbnailSvg({ ...slide, elements }, dims.width, dims.height, 260),
    };
  });
}

export default function StyleStudioPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const createFromTemplate = useProjectsStore((s) => s.createFromTemplate);
  const displayName = useSettingsStore((s) => s.settings.displayName);

  const urlTab = searchParams.get('tab') === 'fonts' ? 'fonts' : 'templates';
  const [activeTab, setActiveTab] = useState<'templates' | 'fonts'>(urlTab);
  const [ratio, setRatio] = useState<'all' | '4:5' | '1:1' | '9:16'>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    setActiveTab(searchParams.get('tab') === 'fonts' ? 'fonts' : 'templates');
  }, [searchParams]);

  const switchTab = (next: 'templates' | 'fonts') => {
    setActiveTab(next);
    setSearchParams({ tab: next }, { replace: true });
  };

  const filtered = useMemo(() => {
    return BUILT_IN_TEMPLATES.filter((t) => (ratio === 'all' ? true : t.aspectRatio === ratio)).filter(
      (t) =>
        search.trim()
          ? `${t.name} ${t.category} ${t.description} ${t.fonts.heading}`
              .toLowerCase()
              .includes(search.toLowerCase())
          : true
    );
  }, [ratio, search]);

  const handleUseTemplate = async (template: CarouselTemplate) => {
    const project = await createFromTemplate(template, null);
    navigate(`/deck/${project.id}`);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--editorial-highlight)]">
            Visual Foundation
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Templates &amp; Fonts
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {BUILT_IN_TEMPLATES.length} tema visual referensi siap pakai lengkap dengan 10 layout slide dan pairing tipografi, atau kelola custom fonts Anda.
          </p>
        </div>

        <div className="inline-flex rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1 text-xs">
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

      {activeTab === 'templates' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3 rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari tema referensi atau font..."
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

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {filtered.map((tpl) => {
              const previews = renderTemplateStoryboardPreviews(tpl, displayName || 'Creator');
              return (
                <article
                  key={tpl.id}
                  className="flex flex-col overflow-hidden rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] shadow-xs"
                >
                  <div className="grid grid-cols-4 gap-2.5 border-b border-[var(--border-color)] bg-[var(--surface-secondary)] p-4">
                    {previews.map((item) => (
                      <div key={item.key} className="space-y-1">
                        <img
                          src={item.dataUrl}
                          alt={`${tpl.name} ${item.layout}`}
                          className="w-full rounded-lg border border-black/10 shadow-xs"
                        />
                        <p className="truncate text-center text-[10px] text-[var(--text-muted)]">
                          {item.layout}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-1 flex-col justify-between space-y-4 p-5">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="accent">{tpl.category}</Badge>
                          <Badge tone="neutral">{tpl.aspectRatio}</Badge>
                          <Badge tone="neutral">{tpl.fonts.heading}</Badge>
                        </div>
                        <ThemeBadgeSwatch template={tpl} className="h-5 w-5" />
                      </div>
                      <h2 className="mt-2.5 text-base font-semibold text-[var(--text-primary)]">
                        {tpl.name}
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {tpl.description}
                      </p>
                    </div>

                    <Button size="sm" className="w-full" onClick={() => void handleUseTemplate(tpl)}>
                      Use Theme
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        <section className="rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 sm:p-6">
          <FontManagerPanel />
        </section>
      )}
    </div>
  );
}
