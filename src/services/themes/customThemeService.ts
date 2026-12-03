import Papa from 'papaparse';
import {
  ensureGoogleFontLoaded,
  resolveMatchingGoogleFont,
} from '@/services/fonts/fontService';
import { db } from '@/services/storage/db';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';
import type {
  CarouselTemplate,
  CustomThemeVisualStyle,
  TemplateCategory,
  TemplateSlideBlueprint,
} from '@/types/domain';
import type {
  AspectRatioKey,
  CarouselThemeStyle,
  GradientColorStop,
  LayoutId,
  Project,
  TextSlideElement,
} from '@/types/project';
import {
  blendHexOverBackground,
  isDarkColor,
  pickReadableTextColor,
} from '@/utils/color';
import { createId } from '@/utils/id';

export interface CompactCustomThemePayload {
  v: 1;
  s: CarouselThemeStyle;
  r: AspectRatioKey;
  d?: string;
  p: [string, string, string, string, string, string, string];
  f: [string, string];
  g?: Array<[number, string]>;
  vs?: [string, string, string, string];
}

export interface FontMatchInfo {
  role: 'heading' | 'body';
  requested: string;
  resolved: string;
  matched: boolean;
}

export interface ParsedCustomThemeResult {
  template: CarouselTemplate;
  fontMatches: FontMatchInfo[];
  compactBytes: number;
}

export const ALL_CAROUSEL_THEME_STYLES: CarouselThemeStyle[] = [
  'minimalis-manrope',
  'monochrome-ink',
  'obsidian-swiss',
  'aura-gradient',
  'espresso-highlight',
  'editorial-ivory',
  'cobalt-blueprint',
  'terracotta-warm',
  'sage-minimal',
  'midnight-neon',
  'crimson-press',
  'soft-card-editorial',
];

const VALID_CATEGORIES: TemplateCategory[] = [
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

const STANDARD_LAYOUTS: LayoutId[] = [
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

const SLIDE_TYPE_BY_LAYOUT: Record<LayoutId, TemplateSlideBlueprint['type']> = {
  'editorial-cover': 'cover',
  'editorial-content': 'content',
  'big-typography': 'content',
  'numbered-list': 'list',
  quote: 'quote',
  comparison: 'comparison',
  statistics: 'stats',
  'image-text': 'image-text',
  'full-image': 'full-image',
  'cta-closing': 'cta',
};

export const CUSTOM_THEME_JSON_SAMPLE = `{
  "name": "Matcha Editorial",
  "category": "Editorial Minimalist",
  "aspectRatio": "4:5",
  "baseLayoutStyle": "minimalis-manrope",
  "description": "Tema editorial bersih dengan aksen hijau matcha dan tipografi serif kontras.",
  "palette": {
    "background": "#F4F6F0",
    "surface": "#E6ECE0",
    "textPrimary": "#15211B",
    "textSecondary": "#48594F",
    "accent": "#2E6F40",
    "ctaBackground": "#15211B",
    "ctaText": "#F4F6F0"
  },
  "fonts": {
    "heading": "Instrument Serif",
    "body": "Plus Jakarta Sans"
  },
  "visualStyle": {
    "alignment": "left",
    "accentStyle": "pill",
    "decoration": "minimal",
    "headerBrand": "bottom-left"
  },
  "gradient": ["#F4F6F0", "#E4EFE0"]
}`;

export const CUSTOM_THEME_CSV_SAMPLE = `name,category,aspectRatio,baseLayoutStyle,background,surface,textPrimary,textSecondary,accent,ctaBackground,ctaText,headingFont,bodyFont,alignment,accentStyle,decoration,headerBrand,gradient,description
Matcha Editorial,Editorial Minimalist,4:5,minimalis-manrope,#F4F6F0,#E6ECE0,#15211B,#48594F,#2E6F40,#15211B,#F4F6F0,Instrument Serif,Plus Jakarta Sans,left,pill,minimal,bottom-left,#F4F6F0|#E4EFE0,Tema editorial bersih dengan aksen hijau matcha dan tipografi serif kontras.`;

function normalizeVisualStyle(
  raw: unknown,
  descriptionHint = '',
  headingFontHint = ''
): CustomThemeVisualStyle | undefined {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const descLower = descriptionHint.toLowerCase();
  const fontLower = headingFontHint.toLowerCase();

  const rawAlign = typeof obj.alignment === 'string' ? obj.alignment.trim().toLowerCase() : '';
  const rawAccent = typeof obj.accentStyle === 'string' ? obj.accentStyle.trim().toLowerCase() : '';
  const rawDecor = typeof obj.decoration === 'string' ? obj.decoration.trim().toLowerCase() : '';
  const rawHeader = typeof obj.headerBrand === 'string' ? obj.headerBrand.trim().toLowerCase() : '';

  const hasExplicit = Boolean(rawAlign || rawAccent || rawDecor || rawHeader);
  const mentionsCircle = /(lingkar|circle|oval|coret|scribble|loop)/i.test(descLower);
  const mentionsSparkle = /(sparkle|bintang|kilau|star|glitter)/i.test(descLower);
  const mentionsHandwriting = /(tulisan tangan|handwrit|shantell|caveat|kalam|casual|kasual)/i.test(
    `${descLower} ${fontLower}`
  );
  const mentionsCenter = /(tengah|center)/i.test(descLower);

  if (!hasExplicit && !mentionsCircle && !mentionsSparkle && !mentionsHandwriting) {
    return undefined;
  }

  const alignment: CustomThemeVisualStyle['alignment'] =
    rawAlign === 'center' || rawAlign === 'left'
      ? rawAlign
      : mentionsCenter || mentionsCircle || mentionsHandwriting
        ? 'center'
        : 'left';

  const accentStyle: CustomThemeVisualStyle['accentStyle'] =
    rawAccent === 'circle' ||
    rawAccent === 'pill' ||
    rawAccent === 'underline' ||
    rawAccent === 'none'
      ? rawAccent
      : mentionsCircle
        ? 'circle'
        : 'pill';

  const decoration: CustomThemeVisualStyle['decoration'] =
    rawDecor === 'sparkles' || rawDecor === 'minimal' || rawDecor === 'frames'
      ? rawDecor
      : mentionsSparkle || mentionsCircle || mentionsHandwriting
        ? 'sparkles'
        : 'minimal';

  const headerBrand: CustomThemeVisualStyle['headerBrand'] =
    rawHeader === 'top-center' || rawHeader === 'bottom-left'
      ? rawHeader
      : alignment === 'center'
        ? 'top-center'
        : 'bottom-left';

  return {
    alignment,
    accentStyle,
    decoration,
    headerBrand,
  };
}

export function normalizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  let clean = raw.trim().replace(/^0x/i, '#');
  if (!clean.startsWith('#')) clean = `#${clean}`;
  if (/^#[0-9a-f]{3}$/i.test(clean)) {
    const r = clean[1];
    const g = clean[2];
    const b = clean[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^#[0-9a-f]{6}$/i.test(clean)) {
    return clean.toUpperCase();
  }
  return fallback;
}

function normalizeThemeStyle(raw: unknown): CarouselThemeStyle {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase() as CarouselThemeStyle;
    if (ALL_CAROUSEL_THEME_STYLES.includes(clean)) return clean;
  }
  return 'minimalis-manrope';
}

function normalizeCategory(raw: unknown): TemplateCategory {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    const matched = VALID_CATEGORIES.find((c) => c.toLowerCase() === clean);
    if (matched) return matched;
  }
  return 'Editorial Minimalist';
}

function normalizeAspectRatio(raw: unknown): AspectRatioKey {
  if (raw === '1:1' || raw === '9:16' || raw === '4:5') return raw;
  return '4:5';
}

function parseGradientStops(raw: unknown): GradientColorStop[] | undefined {
  if (!raw) return undefined;
  let colors: string[] = [];

  if (Array.isArray(raw)) {
    const stops: GradientColorStop[] = [];
    raw.forEach((item, idx) => {
      if (typeof item === 'string') {
        const c = normalizeHexColor(item, '');
        if (c) colors.push(c);
      } else if (Array.isArray(item) && item.length >= 2) {
        const offset = Number(item[0]);
        const c = normalizeHexColor(item[1], '');
        if (c && Number.isFinite(offset)) {
          stops.push({ offset: Math.max(0, Math.min(1, offset)), color: c });
        }
      } else if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const c = normalizeHexColor(obj.color, '');
        const offset = Number(obj.offset);
        if (c) {
          stops.push({
            offset: Number.isFinite(offset)
              ? Math.max(0, Math.min(1, offset))
              : idx / Math.max(1, raw.length - 1),
            color: c,
          });
        }
      }
    });
    if (stops.length >= 2) return stops;
  } else if (typeof raw === 'string') {
    colors = raw
      .split(/[|,;>\s]+/)
      .map((s) => normalizeHexColor(s, ''))
      .filter(Boolean);
  }

  if (colors.length < 2) return undefined;
  return colors.slice(0, 4).map((color, idx, arr) => ({
    offset: Number((idx / Math.max(1, arr.length - 1)).toFixed(2)),
    color,
  }));
}

export function buildStandardThemeSlides(
  palette: CarouselTemplate['palette'],
  gradientStops?: GradientColorStop[]
): TemplateSlideBlueprint[] {
  const hasGradient = Boolean(gradientStops && gradientStops.length >= 2);
  const gradBg = hasGradient ? gradientStops![0].color : palette.background;
  const gradTo = hasGradient ? gradientStops![gradientStops!.length - 1].color : undefined;

  return STANDARD_LAYOUTS.map((layout, idx) => {
    const isCta = layout === 'cta-closing';
    const isQuote = layout === 'quote';
    const bg = isCta ? palette.ctaBackground : isQuote ? palette.surface : gradBg;
    return {
      type: SLIDE_TYPE_BY_LAYOUT[layout],
      layout,
      headline:
        idx === 0
          ? 'Headline Utama yang Tajam & Memikat'
          : isCta
            ? 'Simpan & Terapkan Hari Ini'
            : isQuote
              ? '“Konsistensi visual membuat pesanmu langsung dikenali dalam 1 detik.”'
              : `Poin Strategis #${idx}`,
      body:
        idx === 0
          ? 'Subjudul singkat yang menjelaskan konteks atau nilai utama carousel ini.'
          : isCta
            ? 'Follow akun ini atau simpan postingan agar mudah dibuka kembali nanti.'
            : 'Penjelasan ringkas dan terstruktur dengan kontras warna & hirarki tipografi yang nyaman dibaca.',
      supportingText: idx === 0 ? 'COVER EDITION' : isCta ? 'CALL TO ACTION' : `SLIDE ${idx + 1}`,
      visualDirection: `${layout} theme blueprint`,
      background: bg,
      ...(hasGradient && !isCta && !isQuote
        ? {
            backgroundGradientTo: gradTo,
            backgroundGradientStops: gradientStops!.map((s) => ({ ...s })),
          }
        : {}),
    };
  });
}

function buildCompletePalette(rawPalette: Record<string, unknown>): CarouselTemplate['palette'] {
  const background = normalizeHexColor(
    rawPalette.background ?? rawPalette.bg,
    '#F7F7F5'
  );
  const dark = isDarkColor(background);
  const accent = normalizeHexColor(
    rawPalette.accent ?? rawPalette.accentColor,
    dark ? '#38BDF8' : '#2B4EFF'
  );
  const surface = normalizeHexColor(
    rawPalette.surface ?? rawPalette.card,
    blendHexOverBackground(dark ? '#FFFFFF' : '#111827', background, 0.06)
  );
  const textPrimary = normalizeHexColor(
    rawPalette.textPrimary ?? rawPalette.text ?? rawPalette.primaryColor,
    pickReadableTextColor(background, '#141414', '#F8FAFC')
  );
  const textSecondary = normalizeHexColor(
    rawPalette.textSecondary ?? rawPalette.muted,
    blendHexOverBackground(textPrimary, background, 0.72)
  );
  const ctaBackground = normalizeHexColor(
    rawPalette.ctaBackground ?? rawPalette.ctaBg,
    accent
  );
  const ctaText = normalizeHexColor(
    rawPalette.ctaText ?? rawPalette.ctaForeground,
    pickReadableTextColor(ctaBackground, '#111827', '#FFFFFF')
  );

  return {
    background,
    surface,
    textPrimary,
    textSecondary,
    accent,
    ctaBackground,
    ctaText,
  };
}

export function deflateTemplateToCompact(template: CarouselTemplate): CompactCustomThemePayload {
  const compact: CompactCustomThemePayload = {
    v: 1,
    s: template.themeStyle,
    r: normalizeAspectRatio(template.aspectRatio),
    p: [
      template.palette.background,
      template.palette.surface,
      template.palette.textPrimary,
      template.palette.textSecondary,
      template.palette.accent,
      template.palette.ctaBackground,
      template.palette.ctaText,
    ],
    f: [template.fonts.heading, template.fonts.body],
  };

  const trimmedDesc = template.description?.trim().slice(0, 140);
  if (trimmedDesc) {
    compact.d = trimmedDesc;
  }

  if (template.gradientStops && template.gradientStops.length >= 2) {
    compact.g = template.gradientStops.slice(0, 4).map((stop) => [
      Number(stop.offset.toFixed(2)),
      normalizeHexColor(stop.color, template.palette.background),
    ]);
  }

  if (template.visualStyle) {
    compact.vs = [
      template.visualStyle.alignment || 'left',
      template.visualStyle.accentStyle || 'pill',
      template.visualStyle.decoration || 'minimal',
      template.visualStyle.headerBrand || 'bottom-left',
    ];
  }

  return compact;
}

export function estimateCompactPayloadBytes(template: CarouselTemplate): number {
  const compact = deflateTemplateToCompact(template);
  const json = JSON.stringify(compact);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return json.length;
}

export function inflateCompactToTemplate(
  meta: {
    id: string;
    name: string;
    category?: string;
    createdAt?: string;
    updatedAt?: string;
    ownerId?: string;
  },
  compact: CompactCustomThemePayload
): CarouselTemplate {
  const p = Array.isArray(compact.p) ? compact.p : [];
  const bg = normalizeHexColor(p[0], '#F7F7F5');
  const palette: CarouselTemplate['palette'] = {
    background: bg,
    surface: normalizeHexColor(p[1], '#ECECE8'),
    textPrimary: normalizeHexColor(p[2], pickReadableTextColor(bg, '#141414', '#F8FAFC')),
    textSecondary: normalizeHexColor(p[3], pickReadableTextColor(bg, '#4A4A4A', '#CBD5E1')),
    accent: normalizeHexColor(p[4], '#2B4EFF'),
    ctaBackground: normalizeHexColor(p[5], '#2B4EFF'),
    ctaText: normalizeHexColor(p[6], '#FFFFFF'),
  };

  const gradientStops = parseGradientStops(compact.g);
  const themeStyle = normalizeThemeStyle(compact.s);
  const aspectRatio = normalizeAspectRatio(compact.r);
  const heading = (Array.isArray(compact.f) ? compact.f[0] : '') || 'Playfair Display';
  const body = (Array.isArray(compact.f) ? compact.f[1] : '') || 'Plus Jakarta Sans';
  const visualStyle = Array.isArray(compact.vs)
    ? normalizeVisualStyle({
        alignment: compact.vs[0],
        accentStyle: compact.vs[1],
        decoration: compact.vs[2],
        headerBrand: compact.vs[3],
      })
    : normalizeVisualStyle(undefined, compact.d || '', heading);
  const slides = buildStandardThemeSlides(palette, gradientStops);
  const now = new Date().toISOString();

  return {
    id: meta.id,
    ownerId: meta.ownerId,
    name: meta.name.trim() || 'My Custom Theme',
    themeStyle,
    category: normalizeCategory(meta.category),
    description: compact.d?.trim() || 'Tema visual privat hasil kustomisasi pribadi.',
    aspectRatio,
    isBuiltIn: false,
    customPaletteOverride: true,
    gradientStops,
    visualStyle,
    palette,
    fonts: { heading, body },
    layoutsIncluded: [...STANDARD_LAYOUTS],
    slides,
    createdAt: meta.createdAt || now,
    updatedAt: meta.updatedAt || meta.createdAt || now,
  };
}

function finalizeParsedTemplate(params: {
  id?: string;
  name: string;
  category?: unknown;
  aspectRatio?: unknown;
  themeStyle?: unknown;
  description?: unknown;
  rawPalette: Record<string, unknown>;
  headingFontRaw?: unknown;
  bodyFontRaw?: unknown;
  gradientRaw?: unknown;
  visualStyleRaw?: unknown;
}): ParsedCustomThemeResult {
  const palette = buildCompletePalette(params.rawPalette);
  const gradientStops = parseGradientStops(params.gradientRaw);
  const rawHeading =
    typeof params.headingFontRaw === 'string' && params.headingFontRaw.trim()
      ? params.headingFontRaw.trim()
      : 'Playfair Display';
  const rawBody =
    typeof params.bodyFontRaw === 'string' && params.bodyFontRaw.trim()
      ? params.bodyFontRaw.trim()
      : 'Plus Jakarta Sans';

  const resolvedHead = resolveMatchingGoogleFont(rawHeading);
  const resolvedBody = resolveMatchingGoogleFont(rawBody);
  const descText =
    typeof params.description === 'string' && params.description.trim()
      ? params.description.trim().slice(0, 140)
      : 'Tema visual privat hasil import JSON/CSV.';
  const visualStyle = normalizeVisualStyle(
    params.visualStyleRaw,
    descText,
    resolvedHead.family
  );
  const now = new Date().toISOString();

  const template: CarouselTemplate = {
    id: params.id || createId('mytheme'),
    name: params.name.trim().slice(0, 80) || 'My Custom Theme',
    themeStyle: normalizeThemeStyle(params.themeStyle),
    category: normalizeCategory(params.category),
    description: descText,
    aspectRatio: normalizeAspectRatio(params.aspectRatio),
    isBuiltIn: false,
    customPaletteOverride: true,
    gradientStops,
    visualStyle,
    palette,
    fonts: {
      heading: resolvedHead.family,
      body: resolvedBody.family,
    },
    fontNotes: {
      ...(resolvedHead.matchedFrom ? { headingMatchedFrom: resolvedHead.matchedFrom } : {}),
      ...(resolvedBody.matchedFrom ? { bodyMatchedFrom: resolvedBody.matchedFrom } : {}),
    },
    layoutsIncluded: [...STANDARD_LAYOUTS],
    slides: buildStandardThemeSlides(palette, gradientStops),
    createdAt: now,
    updatedAt: now,
  };

  const fontMatches: FontMatchInfo[] = [
    {
      role: 'heading',
      requested: rawHeading,
      resolved: resolvedHead.family,
      matched: Boolean(resolvedHead.matchedFrom),
    },
    {
      role: 'body',
      requested: rawBody,
      resolved: resolvedBody.family,
      matched: Boolean(resolvedBody.matchedFrom),
    },
  ];

  return {
    template,
    fontMatches,
    compactBytes: estimateCompactPayloadBytes(template),
  };
}

export function parseCustomThemeFromJson(rawInput: string): ParsedCustomThemeResult {
  const stripped = rawInput
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const firstBrace = stripped.indexOf('{');
  const lastBrace = stripped.lastIndexOf('}');
  if (firstBrace < 0 || lastBrace <= firstBrace) {
    throw new Error('Format JSON tidak valid. Pastikan berisi objek { ... } yang utuh.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(stripped.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
  } catch (err) {
    throw new Error(
      `JSON tidak bisa dibaca: ${err instanceof Error ? err.message : 'Syntax error'}`
    );
  }

  // Handle compact payload format directly
  if (parsed.v === 1 && Array.isArray(parsed.p) && Array.isArray(parsed.f)) {
    const compact = parsed as unknown as CompactCustomThemePayload;
    const inflated = inflateCompactToTemplate(
      {
        id: typeof parsed.id === 'string' && parsed.id.trim() ? parsed.id.trim() : createId('mytheme'),
        name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'My Custom Theme',
        category: typeof parsed.category === 'string' ? parsed.category : 'Editorial Minimalist',
      },
      compact
    );
    return {
      template: inflated,
      fontMatches: [
        { role: 'heading', requested: inflated.fonts.heading, resolved: inflated.fonts.heading, matched: false },
        { role: 'body', requested: inflated.fonts.body, resolved: inflated.fonts.body, matched: false },
      ],
      compactBytes: estimateCompactPayloadBytes(inflated),
    };
  }

  const name = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : '';
  if (!name) {
    throw new Error('Field "name" wajib diisi di JSON tema.');
  }

  const rawPalette =
    parsed.palette && typeof parsed.palette === 'object'
      ? (parsed.palette as Record<string, unknown>)
      : parsed;

  const rawFonts =
    parsed.fonts && typeof parsed.fonts === 'object'
      ? (parsed.fonts as Record<string, unknown>)
      : {};

  return finalizeParsedTemplate({
    id: typeof parsed.id === 'string' && parsed.id.startsWith('mytheme_') ? parsed.id : undefined,
    name,
    category: parsed.category,
    aspectRatio: parsed.aspectRatio ?? parsed.ratio,
    themeStyle: parsed.baseLayoutStyle ?? parsed.themeStyle ?? parsed.style,
    description: parsed.description,
    rawPalette,
    headingFontRaw: rawFonts.heading ?? parsed.headingFont,
    bodyFontRaw: rawFonts.body ?? parsed.bodyFont,
    gradientRaw: parsed.gradient ?? parsed.gradientStops,
    visualStyleRaw: parsed.visualStyle,
  });
}

export function parseCustomThemeFromCsv(rawCsv: string): ParsedCustomThemeResult {
  const cleaned = rawCsv
    .replace(/```csv/gi, '')
    .replace(/```/g, '')
    .trim();
  if (!cleaned) {
    throw new Error('Isi CSV masih kosong.');
  }

  const parsed = Papa.parse<string[]>(cleaned, {
    skipEmptyLines: true,
  });

  if (!parsed.data || parsed.data.length < 2) {
    throw new Error('CSV minimal berisi baris header dan 1 baris data tema.');
  }

  const rows = parsed.data;
  const firstHeaders = rows[0].map((h) => h.trim().toLowerCase());
  const record: Record<string, string> = {};

  // Detect 2-column key-value CSV (e.g. field,value)
  if (
    firstHeaders.length === 2 &&
    (firstHeaders[0] === 'field' || firstHeaders[0] === 'key' || firstHeaders[0] === 'property')
  ) {
    for (const row of rows.slice(1)) {
      if (row[0]) {
        record[row[0].trim()] = (row[1] ?? '').trim();
      }
    }
  } else {
    const rawHeaders = rows[0].map((h) => h.trim());
    const values = rows[1];
    rawHeaders.forEach((key, idx) => {
      if (key) {
        record[key] = (values[idx] ?? '').trim();
      }
    });
  }

  // Case-insensitive lookup helper
  const pick = (...keys: string[]): string | undefined => {
    const entries = Object.entries(record);
    for (const k of keys) {
      const found = entries.find(([ek]) => ek.toLowerCase() === k.toLowerCase());
      if (found && found[1].trim()) return found[1].trim();
    }
    return undefined;
  };

  const name = pick('name', 'themeName', 'nama') || '';
  if (!name) {
    throw new Error('Kolom "name" wajib diisi di CSV tema.');
  }

  return finalizeParsedTemplate({
    name,
    category: pick('category', 'kategori'),
    aspectRatio: pick('aspectRatio', 'ratio', 'rasio'),
    themeStyle: pick('baseLayoutStyle', 'themeStyle', 'style'),
    description: pick('description', 'deskripsi'),
    rawPalette: {
      background: pick('background', 'bg', 'backgroundColor'),
      surface: pick('surface', 'card', 'surfaceColor'),
      textPrimary: pick('textPrimary', 'text', 'primaryColor'),
      textSecondary: pick('textSecondary', 'muted'),
      accent: pick('accent', 'accentColor'),
      ctaBackground: pick('ctaBackground', 'ctaBg'),
      ctaText: pick('ctaText', 'ctaForeground'),
    },
    headingFontRaw: pick('headingFont', 'heading', 'fontHeading'),
    bodyFontRaw: pick('bodyFont', 'body', 'fontBody'),
    gradientRaw: pick('gradient', 'gradientStops'),
    visualStyleRaw: {
      alignment: pick('alignment', 'textAlign'),
      accentStyle: pick('accentStyle', 'highlightStyle'),
      decoration: pick('decoration', 'decor'),
      headerBrand: pick('headerBrand', 'brandPosition'),
    },
  });
}

export function extractCustomThemeFromProject(
  project: Project,
  options?: {
    name?: string;
    category?: TemplateCategory;
    description?: string;
  }
): CarouselTemplate {
  const coverSlide = project.slides[0];
  const contentSlide =
    project.slides.find((s, idx) => idx > 0 && s.layout !== 'cta-closing' && s.type !== 'cta') ||
    coverSlide;
  const ctaSlide =
    [...project.slides].reverse().find((s) => s.layout === 'cta-closing' || s.type === 'cta') ||
    project.slides[project.slides.length - 1] ||
    coverSlide;

  const findTextEl = (
    slide: typeof coverSlide | undefined,
    roles: Array<'headline' | 'body' | 'supporting'>
  ): TextSlideElement | undefined => {
    if (!slide) return undefined;
    return slide.elements.find(
      (el): el is TextSlideElement =>
        (el.type === 'text' || el.type === 'heading' || el.type === 'paragraph') &&
        Boolean(el.role && roles.includes(el.role as 'headline' | 'body' | 'supporting'))
    );
  };

  const headEl = findTextEl(contentSlide, ['headline']) || findTextEl(coverSlide, ['headline']);
  const bodyEl = findTextEl(contentSlide, ['body']) || findTextEl(coverSlide, ['body']);
  const decorEl =
    contentSlide?.elements.find(
      (el) => el.role === 'decor' && (el.type === 'rect' || el.type === 'circle' || el.type === 'divider')
    ) ||
    coverSlide?.elements.find(
      (el) => el.role === 'decor' && (el.type === 'rect' || el.type === 'circle' || el.type === 'divider')
    );

  const background = normalizeHexColor(
    contentSlide?.background || coverSlide?.background || project.brandSnapshot?.secondaryColor,
    '#F7F7F5'
  );
  const dark = isDarkColor(background);
  const accent = normalizeHexColor(
    (decorEl && 'fill' in decorEl ? decorEl.fill : undefined) ||
      project.brandSnapshot?.accentColor,
    dark ? '#38BDF8' : '#2B4EFF'
  );
  const textPrimary = normalizeHexColor(
    headEl?.color || project.brandSnapshot?.primaryColor,
    pickReadableTextColor(background, '#141414', '#F8FAFC')
  );
  const textSecondary = normalizeHexColor(
    bodyEl?.color,
    blendHexOverBackground(textPrimary, background, 0.72)
  );
  const surface = blendHexOverBackground(dark ? '#FFFFFF' : '#111827', background, 0.06);
  const ctaBackground = normalizeHexColor(ctaSlide?.background, accent);
  const ctaText = pickReadableTextColor(ctaBackground, '#111827', '#FFFFFF');

  const palette: CarouselTemplate['palette'] = {
    background,
    surface,
    textPrimary,
    textSecondary,
    accent,
    ctaBackground,
    ctaText,
  };

  const gradientStops =
    coverSlide?.backgroundGradientStops && coverSlide.backgroundGradientStops.length >= 2
      ? coverSlide.backgroundGradientStops.slice(0, 4).map((s) => ({ ...s }))
      : undefined;

  const rawHeading = headEl?.fontFamily || project.brandSnapshot?.headingFont || 'Playfair Display';
  const rawBody = bodyEl?.fontFamily || project.brandSnapshot?.bodyFont || 'Plus Jakarta Sans';
  const headingResolved = resolveMatchingGoogleFont(rawHeading);
  const bodyResolved = resolveMatchingGoogleFont(rawBody);
  const now = new Date().toISOString();

  return {
    id: createId('mytheme'),
    name: options?.name?.trim() || `${project.title || 'Custom'} Theme`,
    themeStyle: project.themeStyle || 'minimalis-manrope',
    category: options?.category || 'Editorial Minimalist',
    description:
      options?.description?.trim() ||
      `Disimpan dari deck "${project.title || 'Untitled'}" (${project.aspectRatio}).`,
    aspectRatio: normalizeAspectRatio(project.aspectRatio),
    isBuiltIn: false,
    customPaletteOverride: true,
    gradientStops,
    palette,
    fonts: {
      heading: headingResolved.family,
      body: bodyResolved.family,
    },
    layoutsIncluded: [...STANDARD_LAYOUTS],
    slides: buildStandardThemeSlides(palette, gradientStops),
    createdAt: now,
    updatedAt: now,
  };
}

export function exportCustomThemeToJson(template: CarouselTemplate): string {
  const payload = {
    name: template.name,
    category: template.category,
    aspectRatio: template.aspectRatio,
    baseLayoutStyle: template.themeStyle,
    description: template.description,
    palette: template.palette,
    fonts: template.fonts,
    ...(template.visualStyle ? { visualStyle: template.visualStyle } : {}),
    ...(template.gradientStops && template.gradientStops.length >= 2
      ? { gradient: template.gradientStops.map((s) => s.color) }
      : {}),
  };
  return JSON.stringify(payload, null, 2);
}

export function exportCustomThemeToCsv(template: CarouselTemplate): string {
  const gradientStr =
    template.gradientStops && template.gradientStops.length >= 2
      ? template.gradientStops.map((s) => s.color).join('|')
      : '';
  return Papa.unparse([
    {
      name: template.name,
      category: template.category,
      aspectRatio: template.aspectRatio,
      baseLayoutStyle: template.themeStyle,
      background: template.palette.background,
      surface: template.palette.surface,
      textPrimary: template.palette.textPrimary,
      textSecondary: template.palette.textSecondary,
      accent: template.palette.accent,
      ctaBackground: template.palette.ctaBackground,
      ctaText: template.palette.ctaText,
      headingFont: template.fonts.heading,
      bodyFont: template.fonts.body,
      alignment: template.visualStyle?.alignment || 'left',
      accentStyle: template.visualStyle?.accentStyle || 'pill',
      decoration: template.visualStyle?.decoration || 'minimal',
      headerBrand: template.visualStyle?.headerBrand || 'bottom-left',
      gradient: gradientStr,
      description: template.description,
    },
  ]);
}

export function buildCustomThemeAiExtractionPrompt(format: 'json' | 'csv'): string {
  const styleList = ALL_CAROUSEL_THEME_STYLES.join(', ');
  const fontHint =
    'Pilih font Google Fonts GRATIS yang paling mirip secara visual (contoh Sans: Inter, Plus Jakarta Sans, Manrope, DM Sans, Montserrat, Poppins, Space Grotesk, Syne, Outfit, Jost; contoh Handwriting/Casual: Shantell Sans, Caveat, Kalam, Patrick Hand; contoh Serif/Editorial: Playfair Display, Cormorant Garamond, EB Garamond, Instrument Serif, Fraunces, Bodoni Moda, Lora). Jangan pakai font berbayar tanpa memadankannya ke Google Fonts terdekat.';

  if (format === 'csv') {
    return [
      'Analisa gambar desain / carousel yang saya lampirkan.',
      'Ekstrak identitas visualnya (palet warna hex, kontras teks, gradasi jika ada, tata letak/alignment, gaya highlight aksen apakah lingkaran coretan/pill/garis bawah, dekorasi sparkles/bintang jika ada, posisi brand atas-tengah atau bawah-kiri, serta pasangan font heading & body).',
      fontHint,
      `Untuk kolom baseLayoutStyle, pilih SATU yang paling mendekati dari daftar ini: ${styleList}.`,
      '',
      'Keluarkan HASIL AKHIR HANYA dalam 1 blok kode CSV valid (2 baris: header + data) persis dengan kolom berikut:',
      '```csv',
      'name,category,aspectRatio,baseLayoutStyle,background,surface,textPrimary,textSecondary,accent,ctaBackground,ctaText,headingFont,bodyFont,alignment,accentStyle,decoration,headerBrand,gradient,description',
      'Nama Tema Singkat,Editorial Minimalist,4:5,minimalis-manrope,#HEXBG,#HEXSURFACE,#HEXTEXT1,#HEXTEXT2,#HEXACCENT,#HEXCTABG,#HEXCTATEXT,Google Heading Font,Google Body Font,center|left,circle|pill|underline|none,sparkles|minimal|frames,top-center|bottom-left,#HEX1|#HEX2,Deskripsi singkat 1 kalimat',
      '```',
      'Catatan: Jika desain tidak memakai gradasi, kosongkan kolom gradient. Jangan tambahkan teks penjelasan di luar blok CSV.',
    ].join('\n');
  }

  return [
    'Analisa gambar desain / carousel yang saya lampirkan.',
    'Ekstrak identitas visualnya secara presisi (palet warna hex, warna card/surface, warna teks utama & sekunder, warna aksen, tombol CTA, gradasi jika ada, karakter layout, dan gaya visual khas seperti posisi teks, lingkaran coretan tangan/pill, ornamen sparkles, dan posisi brand signature).',
    fontHint,
    `Untuk field "baseLayoutStyle", pilih SATU nilai paling cocok dari: ${styleList}.`,
    `Untuk field "category", pilih SATU dari: ${VALID_CATEGORIES.join(', ')}.`,
    '',
    'Keluarkan HASIL AKHIR HANYA dalam 1 blok kode JSON valid seperti template ini (tanpa teks tambahan di luar blok JSON):',
    '```json',
    '{',
    '  "name": "Nama Tema Singkat",',
    '  "category": "Editorial Minimalist",',
    '  "aspectRatio": "4:5",',
    '  "baseLayoutStyle": "minimalis-manrope",',
    '  "description": "Ringkasan karakter visual desain ini dalam 1 kalimat",',
    '  "palette": {',
    '    "background": "#FFFFFF",',
    '    "surface": "#F3F4F6",',
    '    "textPrimary": "#111827",',
    '    "textSecondary": "#4B5563",',
    '    "accent": "#2563EB",',
    '    "ctaBackground": "#2563EB",',
    '    "ctaText": "#FFFFFF"',
    '  },',
    '  "fonts": {',
    '    "heading": "Playfair Display",',
    '    "body": "Plus Jakarta Sans"',
    '  },',
    '  "visualStyle": {',
    '    "alignment": "center",',
    '    "accentStyle": "circle",',
    '    "decoration": "sparkles",',
    '    "headerBrand": "top-center"',
    '  },',
    '  "gradient": []',
    '}',
    '```',
    'Aturan "visualStyle": alignment ("center" atau "left"), accentStyle ("circle" jika kata penting dilingkari tangan/oval, "pill" jika blok kotak/pill, "underline" jika garis bawah, "none" jika polos), decoration ("sparkles" jika ada bintang/kilau kecil, "frames" jika pakai card frame, "minimal" jika bersih), headerBrand ("top-center" jika nama/logo di atas tengah, "bottom-left" jika footer kiri bawah).',
    'Isi "gradient": ["#HEX1", "#HEX2"] hanya jika gambar memang memiliki background gradasi.',
  ].join('\n');
}

export async function listPrivateCustomThemes(): Promise<CarouselTemplate[]> {
  const localRaw = await db.templates.toArray();
  const localCustom = localRaw.filter((t) => !t.isBuiltIn);
  const byId = new Map<string, CarouselTemplate>();
  for (const tpl of localCustom) {
    byId.set(tpl.id, tpl);
  }

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const sessionRes = await client?.auth.getSession();
      const userId = sessionRes?.data.session?.user?.id;
      if (client && userId) {
        const { data, error } = await client
          .from('templates')
          .select('id, owner_id, name, category, template_data, is_public, created_at, updated_at')
          .eq('owner_id', userId)
          .eq('is_public', false)
          .order('updated_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          const toCache: CarouselTemplate[] = [];
          for (const row of data) {
            const rawData = row.template_data as Record<string, unknown> | null;
            if (!rawData || typeof rawData !== 'object') continue;
            let inflated: CarouselTemplate;
            if (rawData.v === 1 && Array.isArray(rawData.p) && Array.isArray(rawData.f)) {
              inflated = inflateCompactToTemplate(
                {
                  id: String(row.id),
                  ownerId: String(row.owner_id || userId),
                  name: String(row.name || 'My Theme'),
                  category: String(row.category || 'Editorial Minimalist'),
                  createdAt: String(row.created_at || new Date().toISOString()),
                  updatedAt: String(row.updated_at || row.created_at || new Date().toISOString()),
                },
                rawData as unknown as CompactCustomThemePayload
              );
            } else {
              // Legacy full-object fallback if ever saved previously
              inflated = {
                ...(rawData as unknown as CarouselTemplate),
                id: String(row.id),
                ownerId: String(row.owner_id || userId),
                name: String(row.name || (rawData.name as string) || 'My Theme'),
                isBuiltIn: false,
                customPaletteOverride: true,
              };
            }

            const existing = byId.get(inflated.id);
            const cloudTs = Date.parse(inflated.updatedAt || inflated.createdAt || '') || 0;
            const localTs = existing
              ? Date.parse(existing.updatedAt || existing.createdAt || '') || 0
              : -1;
            if (!existing || cloudTs >= localTs) {
              byId.set(inflated.id, inflated);
              toCache.push(inflated);
            }
          }
          if (toCache.length > 0) {
            await db.templates.bulkPut(toCache);
          }
        }
      }
    } catch (err) {
      console.warn('[CustomThemes] Gagal pull tema privat dari cloud:', err);
    }
  }

  const list = Array.from(byId.values()).sort((a, b) =>
    (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
  );

  // Warm Google Fonts in background for loaded custom themes
  const fontFamilies = new Set<string>();
  for (const tpl of list) {
    if (tpl.fonts.heading) fontFamilies.add(tpl.fonts.heading);
    if (tpl.fonts.body) fontFamilies.add(tpl.fonts.body);
  }
  fontFamilies.forEach((fam) => {
    void ensureGoogleFontLoaded(fam);
  });

  return list;
}

export async function savePrivateCustomTheme(
  input: CarouselTemplate
): Promise<{
  template: CarouselTemplate;
  cloudSynced: boolean;
  compactBytes: number;
  cloudError?: string;
}> {
  const headingLoaded = await ensureGoogleFontLoaded(input.fonts.heading);
  const bodyLoaded = await ensureGoogleFontLoaded(input.fonts.body);
  const now = new Date().toISOString();

  const normalized: CarouselTemplate = {
    ...input,
    id: input.id || createId('mytheme'),
    isBuiltIn: false,
    customPaletteOverride: true,
    fonts: {
      heading: headingLoaded || input.fonts.heading,
      body: bodyLoaded || input.fonts.body,
    },
    layoutsIncluded:
      input.layoutsIncluded && input.layoutsIncluded.length > 0
        ? input.layoutsIncluded
        : [...STANDARD_LAYOUTS],
    slides:
      input.slides && input.slides.length >= 4
        ? input.slides
        : buildStandardThemeSlides(input.palette, input.gradientStops),
    createdAt: input.createdAt || now,
    updatedAt: now,
  };

  const compact = deflateTemplateToCompact(normalized);
  const compactBytes = estimateCompactPayloadBytes(normalized);

  await db.templates.put(normalized);

  if (!isSupabaseConfigured()) {
    return { template: normalized, cloudSynced: false, compactBytes };
  }

  try {
    const client = getSupabaseClient();
    const sessionRes = await client?.auth.getSession();
    const userId = sessionRes?.data.session?.user?.id;
    if (!client || !userId) {
      return {
        template: normalized,
        cloudSynced: false,
        compactBytes,
        cloudError: 'Masuk dengan akun agar tema privat ikut tersinkron ke cloud.',
      };
    }

    const withOwner: CarouselTemplate = { ...normalized, ownerId: userId };
    await db.templates.put(withOwner);

    const { error } = await client.from('templates').upsert(
      {
        id: withOwner.id,
        owner_id: userId,
        name: withOwner.name,
        category: withOwner.category,
        template_data: compact,
        is_public: false,
        created_at: withOwner.createdAt,
        updated_at: withOwner.updatedAt,
      },
      { onConflict: 'id' }
    );

    if (error) {
      return {
        template: withOwner,
        cloudSynced: false,
        compactBytes,
        cloudError: error.message,
      };
    }

    return { template: withOwner, cloudSynced: true, compactBytes };
  } catch (err) {
    return {
      template: normalized,
      cloudSynced: false,
      compactBytes,
      cloudError: err instanceof Error ? err.message : 'Gagal sinkron ke Supabase.',
    };
  }
}

export async function deletePrivateCustomTheme(id: string): Promise<void> {
  await db.templates.delete(id);
  if (!isSupabaseConfigured()) return;
  try {
    const client = getSupabaseClient();
    const sessionRes = await client?.auth.getSession();
    const userId = sessionRes?.data.session?.user?.id;
    if (client && userId) {
      await client.from('templates').delete().eq('id', id).eq('owner_id', userId);
    }
  } catch (err) {
    console.warn('[CustomThemes] Gagal hapus dari cloud:', err);
  }
}
