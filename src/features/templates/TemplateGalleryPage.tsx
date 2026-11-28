import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { BUILT_IN_TEMPLATES } from '@/constants/templates';
import { resolveCanvasDimensions } from '@/constants/dimensions';
import { buildLayoutElements } from '@/features/templates/layoutEngine';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import type { CarouselTemplate, TemplateCategory } from '@/types/domain';
import { generateSlideThumbnailSvg } from '@/utils/thumbnail';

const CATEGORIES: Array<'All' | TemplateCategory> = [
  'All',
  'Editorial Minimalist',
  'Educational',
  'Corporate',
  'Pastel Modern',
  'Typography Focus',
  'Data & Statistics',
  'Storytelling',
  'Comparison',
  'Listicle',
  'Quote',
  'Tutorial',
];

function renderTemplateCoverPreview(template: CarouselTemplate): string {
  const dims = resolveCanvasDimensions(template.aspectRatio);
  const first = template.slides[0];
  const slide = {
    id: 'preview',
    type: first.type,
    headline: first.headline,
    body: first.body,
    supportingText: first.supportingText,
    visualDirection: first.visualDirection,
    imagePrompt: '',
    layout: first.layout,
    background: first.background,
    elements: [],
  };
  const elements = buildLayoutElements(slide, {
    width: dims.width,
    height: dims.height,
    slideIndex: 0,
    totalSlides: template.slides.length,
    palette: template.palette,
    headingFont: template.fonts.heading,
    bodyFont: template.fonts.body,
    brandName: 'Carousel Studio',
  });
  return generateSlideThumbnailSvg({ ...slide, elements }, dims.width, dims.height);
}

export default function TemplateGalleryPage() {
  const navigate = useNavigate();
  const createFromTemplate = useProjectsStore((s) => s.createFromTemplate);
  const brands = useBrandsStore((s) => s.brands);

  const [category, setCategory] = useState<'All' | TemplateCategory>('All');
  const [ratio, setRatio] = useState<'all' | '4:5' | '1:1' | '9:16'>('all');
  const [search, setSearch] = useState('');
  const [selectedBrandId, setSelectedBrandId] = useState<string>(brands[0]?.id || '');

  const filtered = useMemo(() => {
    return BUILT_IN_TEMPLATES.filter((t) => (category === 'All' ? true : t.category === category))
      .filter((t) => (ratio === 'all' ? true : t.aspectRatio === ratio))
      .filter((t) =>
        search.trim()
          ? `${t.name} ${t.category} ${t.description}`.toLowerCase().includes(search.toLowerCase())
          : true
      );
  }, [category, ratio, search]);

  const handleApply = async (template: CarouselTemplate) => {
    const brand = brands.find((b) => b.id === selectedBrandId) || null;
    const project = await createFromTemplate(template, brand);
    navigate(`/editor/${project.id}`);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)]">Template Gallery</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Modular multi-slide templates across 11 design categories — cover, content, list, quote, comparison, and CTA.
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          Apply with Brand:
          <select
            value={selectedBrandId}
            onChange={(e) => setSelectedBrandId(e.target.value)}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
          >
            <option value="">Template Default</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Filters */}
      <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search templates..."
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] py-2 pl-9 pr-3 text-sm"
            />
          </div>

          <select
            aria-label="Filter by aspect ratio"
            value={ratio}
            onChange={(e) => setRatio(e.target.value as typeof ratio)}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm"
          >
            <option value="all">All Aspect Ratios</option>
            <option value="4:5">4:5 Portrait</option>
            <option value="1:1">1:1 Square</option>
            <option value="9:16">9:16 Story</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                category === cat
                  ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                  : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((tpl) => {
          const previewSrc = renderTemplateCoverPreview(tpl);
          return (
            <article
              key={tpl.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)]"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-[var(--surface-secondary)] p-4 flex items-center justify-center">
                <img
                  src={previewSrc}
                  alt={tpl.name}
                  className="max-h-full rounded-lg border border-[var(--border-color)] shadow-sm"
                />
              </div>

              <div className="flex flex-1 flex-col justify-between p-4 space-y-3">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="accent">{tpl.category}</Badge>
                    <Badge tone="neutral">{tpl.aspectRatio}</Badge>
                    <Badge tone="neutral">{tpl.layoutsIncluded.length} layouts</Badge>
                  </div>
                  <h2 className="mt-2 text-sm font-semibold text-[var(--text-primary)]">{tpl.name}</h2>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">{tpl.description}</p>
                </div>

                <Button size="sm" className="w-full" onClick={() => void handleApply(tpl)}>
                  Apply Template
                </Button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
