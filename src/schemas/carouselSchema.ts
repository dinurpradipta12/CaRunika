import { z } from 'zod';
import type { LayoutId, SlideType } from '@/types/project';

export const SLIDE_TYPES: SlideType[] = [
  'cover',
  'content',
  'list',
  'quote',
  'comparison',
  'stats',
  'image-text',
  'full-image',
  'cta',
];

export const LAYOUT_IDS: LayoutId[] = [
  'editorial-cover',
  'editorial-content',
  'big-typography',
  'numbered-list',
  'quote',
  'comparison',
  'statistics',
  'image-text',
  'full-image',
  'cta-closing',
];

export function normalizeSlideType(raw?: string): SlideType {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'cover' || val === 'hook') return 'cover';
  if (val === 'list' || val === 'listicle' || val === 'numbered') return 'list';
  if (val === 'quote' || val === 'testimonial') return 'quote';
  if (val === 'comparison' || val === 'compare' || val === 'vs') return 'comparison';
  if (val === 'stats' || val === 'stat' || val === 'statistics' || val === 'data') return 'stats';
  if (val === 'image-text' || val === 'image+text' || val === 'visual') return 'image-text';
  if (val === 'full-image' || val === 'photo') return 'full-image';
  if (val === 'cta' || val === 'closing' || val === 'outro') return 'cta';
  return 'content';
}

export function normalizeLayoutId(raw?: string, fallbackType?: SlideType): LayoutId {
  const val = (raw || '').trim().toLowerCase();
  const aliasMap: Record<string, LayoutId> = {
    'editorial-cover': 'editorial-cover',
    'editorial-content': 'editorial-content',
    'big-typography': 'big-typography',
    'numbered-list': 'numbered-list',
    quote: 'quote',
    comparison: 'comparison',
    statistics: 'statistics',
    'image-text': 'image-text',
    'full-image': 'full-image',
    'cta-closing': 'cta-closing',
    cta: 'cta-closing',
    list: 'numbered-list',
    stats: 'statistics',
  };
  if (val && aliasMap[val]) return aliasMap[val];

  switch (fallbackType) {
    case 'cover':
      return 'editorial-cover';
    case 'list':
      return 'numbered-list';
    case 'quote':
      return 'quote';
    case 'comparison':
      return 'comparison';
    case 'stats':
      return 'statistics';
    case 'image-text':
      return 'image-text';
    case 'full-image':
      return 'full-image';
    case 'cta':
      return 'cta-closing';
    default:
      return 'editorial-content';
  }
}

export function normalizeHexColor(raw?: string, fallback = '#FFFFFF'): string {
  const val = (raw || '').trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(val)) {
    return val.toUpperCase();
  }
  return fallback;
}

export function inferSmartSlideTypeAndLayout(
  slideIndex: number,
  totalSlides: number,
  headline: string,
  subheadline: string,
  body: string
): { type: SlideType; layout: LayoutId } {
  if (slideIndex === 0) {
    return { type: 'cover', layout: 'editorial-cover' };
  }
  if (totalSlides > 1 && slideIndex === totalSlides - 1) {
    return { type: 'cta', layout: 'cta-closing' };
  }

  const trimmedBody = (body || '').replace(/\\n/g, '\n').trim();
  const lines = trimmedBody
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const bulletLines = lines.filter((l) => /^(\d+[.)]|[-•])\s+/.test(l));
  const inlineNumberedCount = (trimmedBody.match(/(?:^|\s)\d+[.)]\s+/g) || []).length;
  const inlineBulletCount = (trimmedBody.match(/(?:^|\s)[•]\s+/g) || []).length;

  if (
    bulletLines.length >= 2 ||
    inlineNumberedCount >= 2 ||
    inlineBulletCount >= 2 ||
    lines.length >= 3
  ) {
    return { type: 'list', layout: 'numbered-list' };
  }
  if (/\b(vs\.?|versus|dibanding)\b/i.test(`${headline} ${subheadline}`)) {
    return { type: 'comparison', layout: 'comparison' };
  }
  if (/(\d+[.,]?\d*\s*%|\b\d+[xX]\b)/.test(headline)) {
    return { type: 'stats', layout: 'statistics' };
  }
  if ((!trimmedBody && subheadline.trim().length > 0) || (trimmedBody.length > 0 && trimmedBody.length <= 85 && slideIndex === 1)) {
    return { type: 'content', layout: 'big-typography' };
  }
  if (slideIndex === 3 && totalSlides >= 6) {
    return { type: 'quote', layout: 'quote' };
  }
  return { type: 'content', layout: 'editorial-content' };
}

export const canonicalSlideSchema = z.object({
  id: z.string().trim().min(1).optional(),
  type: z.string().optional().default('content'),
  headline: z.string().trim().min(1, 'Slide headline is required'),
  body: z.string().optional().default(''),
  supportingText: z.string().optional().default(''),
  visualDirection: z.string().optional().default('Clean editorial hierarchy with balanced whitespace'),
  imagePrompt: z.string().optional().default(''),
  layout: z.string().optional(),
  layoutLocked: z.boolean().optional(),
  background: z.string().optional().default('#FFFFFF'),
});

export const canonicalProjectMetaSchema = z.object({
  title: z.string().trim().min(1, 'Project title is required'),
  platform: z.string().trim().optional().default('Instagram'),
  aspectRatio: z.enum(['4:5', '1:1', '9:16', 'custom']).optional().default('4:5'),
  brandId: z.string().nullable().optional().default(null),
  totalSlides: z.number().int().positive().optional(),
});

export const canonicalCarouselSchema = z
  .object({
    project: canonicalProjectMetaSchema,
    slides: z.array(canonicalSlideSchema).min(1, 'At least one slide is required'),
  })
  .transform((data) => {
    const usedIds = new Set<string>();
    const normalizedSlides = data.slides.map((slide, index) => {
      const normalizedType = normalizeSlideType(slide.type);
      const baseId = slide.id || `slide-${String(index + 1).padStart(3, '0')}`;
      let uniqueId = baseId;
      let suffix = 1;
      while (usedIds.has(uniqueId)) {
        uniqueId = `${baseId}-${suffix++}`;
      }
      usedIds.add(uniqueId);

      return {
        id: uniqueId,
        type: normalizedType,
        headline: slide.headline.trim(),
        body: (slide.body ?? '').trim(),
        supportingText: (slide.supportingText ?? '').trim(),
        visualDirection: (slide.visualDirection || 'Balanced editorial typography').trim(),
        imagePrompt: (slide.imagePrompt ?? '').trim(),
        layout: normalizeLayoutId(slide.layout, normalizedType),
        ...(slide.layoutLocked ? { layoutLocked: true } : {}),
        background: normalizeHexColor(slide.background, '#FFFFFF'),
      };
    });

    return {
      project: {
        title: data.project.title.trim(),
        platform: data.project.platform || 'Instagram',
        aspectRatio: data.project.aspectRatio || '4:5',
        brandId: data.project.brandId ?? null,
        totalSlides: normalizedSlides.length,
      },
      slides: normalizedSlides,
    };
  });

export type ValidatedCanonicalCarousel = z.infer<typeof canonicalCarouselSchema>;

export interface ValidationDiagnostic {
  path: string;
  message: string;
}

export function validateCanonicalCarousel(input: unknown): {
  success: boolean;
  data?: ValidatedCanonicalCarousel;
  errors: ValidationDiagnostic[];
} {
  const parsed = canonicalCarouselSchema.safeParse(input);
  if (parsed.success) {
    return { success: true, data: parsed.data, errors: [] };
  }
  const errors: ValidationDiagnostic[] = parsed.error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join('.') : 'root',
    message: issue.message,
  }));
  return { success: false, errors };
}
