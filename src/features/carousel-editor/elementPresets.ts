import type { NewSlideElementInput } from '@/stores/useEditorStore';
import type { BrandSnapshot, Project, TextSlideElement } from '@/types/project';

/**
 * Shared element factories (ported from Arune's Docked Canvas Toolstrip) so the
 * toolstrip, left sidebar, and inspector insert identical, proportionally sized elements.
 */

export type ShapePresetId =
  | 'rectangle'
  | 'rounded-rect'
  | 'circle'
  | 'pill'
  | 'line'
  | 'triangle'
  | 'star'
  | 'diamond'
  | 'hexagon'
  | 'arrow'
  | 'heart';

export interface ShapePresetOption {
  id: ShapePresetId;
  label: string;
  /** SVG path markup for SVG-based shapes (uses currentColor so fill recolors it). */
  svg?: string;
}

export const SHAPE_PRESETS: ShapePresetOption[] = [
  { id: 'rectangle', label: 'Kotak' },
  { id: 'rounded-rect', label: 'Rounded' },
  { id: 'circle', label: 'Lingkaran' },
  { id: 'pill', label: 'Pill' },
  { id: 'line', label: 'Garis' },
  {
    id: 'triangle',
    label: 'Segitiga',
    svg: '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 6L96 92H4z" fill="currentColor"/></svg>',
  },
  {
    id: 'star',
    label: 'Bintang',
    svg: '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 4l13.5 29.6 32.3 3.5-24.1 21.8 6.8 31.8L50 74.6 21.5 90.7l6.8-31.8L4.2 37.1l32.3-3.5z" fill="currentColor"/></svg>',
  },
  {
    id: 'diamond',
    label: 'Diamond',
    svg: '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 4l46 46-46 46L4 50z" fill="currentColor"/></svg>',
  },
  {
    id: 'hexagon',
    label: 'Hexagon',
    svg: '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M27 8h46l23 42-23 42H27L4 50z" fill="currentColor"/></svg>',
  },
  {
    id: 'arrow',
    label: 'Panah',
    svg: '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M6 40h56V18l32 32-32 32V60H6z" fill="currentColor"/></svg>',
  },
  {
    id: 'heart',
    label: 'Heart',
    svg: '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 90S6 62 6 32C6 17 18 6 32 6c8 0 14 4 18 10 4-6 10-10 18-10 14 0 26 11 26 26 0 30-44 58-44 58z" fill="currentColor"/></svg>',
  },
];

export const RADIUS_CHIPS = [0, 8, 16, 24, 36, 50];

const base = {
  rotation: 0,
  opacity: 1,
  locked: false,
  hidden: false,
} as const;

export function buildShapeElement(
  project: Pick<Project, 'width' | 'height'>,
  kind: ShapePresetId,
  options: { fill: string; radius?: number }
): NewSlideElementInput {
  const unit = project.width / 1080;
  const size = Math.round(280 * unit);
  const cx = Math.round(project.width / 2);
  const cy = Math.round(project.height / 2);
  const preset = SHAPE_PRESETS.find((p) => p.id === kind);

  if (preset?.svg) {
    return {
      ...base,
      type: 'svg',
      name: `${preset.label} Shape`,
      svgContent: preset.svg,
      fill: options.fill,
      x: cx - size / 2,
      y: cy - size / 2,
      width: size,
      height: size,
    };
  }

  if (kind === 'circle') {
    return {
      ...base,
      type: 'circle',
      name: 'Lingkaran',
      x: cx - size / 2,
      y: cy - size / 2,
      width: size,
      height: size,
      fill: options.fill,
      stroke: 'transparent',
      strokeWidth: 0,
      borderRadius: 999,
    };
  }

  if (kind === 'line') {
    const w = Math.round(project.width * 0.6);
    return {
      ...base,
      type: 'line',
      name: 'Garis',
      x: cx - w / 2,
      y: cy,
      width: w,
      height: Math.max(2, Math.round(4 * unit)),
      fill: options.fill,
      stroke: 'transparent',
      strokeWidth: Math.max(2, Math.round(4 * unit)),
      borderRadius: 0,
    };
  }

  const isPill = kind === 'pill';
  const w = isPill ? Math.round(420 * unit) : Math.round(380 * unit);
  const h = isPill ? Math.round(110 * unit) : Math.round(240 * unit);
  return {
    ...base,
    type: 'rect',
    name: isPill ? 'Pill' : kind === 'rounded-rect' ? 'Rounded Rectangle' : 'Kotak',
    x: cx - w / 2,
    y: cy - h / 2,
    width: w,
    height: h,
    fill: options.fill,
    stroke: 'transparent',
    strokeWidth: 0,
    borderRadius: isPill ? 999 : kind === 'rectangle' ? options.radius ?? 0 : options.radius ?? 16,
  };
}

export function buildQuickTextElement(
  project: Pick<Project, 'width' | 'height'>,
  brand?: BrandSnapshot | null
): NewSlideElementInput {
  const unit = project.width / 1080;
  const w = Math.round(project.width * 0.78);
  const h = Math.round(140 * unit);
  return {
    ...base,
    type: 'heading',
    name: 'Teks Baru',
    text: 'Ketik judul di sini',
    x: Math.round((project.width - w) / 2),
    y: Math.round(project.height / 2 - h / 2),
    width: w,
    height: h,
    fontFamily: brand?.headingFont || 'Playfair Display',
    fontSize: Math.round(64 * unit),
    fontWeight: 700,
    italic: false,
    underline: false,
    textAlign: 'center',
    lineHeight: 1.15,
    letterSpacing: 0,
    color: brand?.primaryColor || '#1F2933',
    textTransform: 'none',
  };
}

export type EngagementStickerId =
  | 'swipe-pill'
  | 'next-arrow'
  | 'swipe-minimal'
  | 'cta-save'
  | 'cta-follow'
  | 'cta-comment';

export const ENGAGEMENT_STICKERS: Array<{ id: EngagementStickerId; label: string; hint: string }> = [
  { id: 'swipe-pill', label: 'SWIPE 👉', hint: 'Pill ajakan geser' },
  { id: 'next-arrow', label: 'NEXT →', hint: 'Badge slide berikutnya' },
  { id: 'swipe-minimal', label: 'SWIPE TO READ ⚡', hint: 'Ajakan minimal tengah' },
  { id: 'cta-save', label: 'Kartu Simpan Post', hint: 'CTA simpan & bagikan' },
  { id: 'cta-follow', label: 'Badge Follow', hint: 'CTA follow akun' },
  { id: 'cta-comment', label: 'Kartu Komentar', hint: 'CTA diskusi kolom komentar' },
];

function textPiece(
  partial: Partial<Omit<TextSlideElement, 'id' | 'zIndex'>> &
    Pick<TextSlideElement, 'text' | 'x' | 'y' | 'width' | 'height'>
): NewSlideElementInput {
  return {
    ...base,
    type: 'text',
    name: partial.name || 'Sticker Text',
    fontFamily: 'Plus Jakarta Sans',
    fontSize: 24,
    fontWeight: 700,
    italic: false,
    underline: false,
    textAlign: 'center',
    lineHeight: 1.25,
    letterSpacing: 40,
    color: '#111827',
    textTransform: 'none',
    ...partial,
  } as NewSlideElementInput;
}

export function buildEngagementSticker(
  project: Pick<Project, 'width' | 'height'>,
  id: EngagementStickerId,
  colors: { accent: string; ink: string; surface: string },
  handle = '@brand'
): NewSlideElementInput[] {
  const u = project.width / 1080;
  const W = project.width;
  const H = project.height;
  const bottomY = H - Math.round(150 * u);

  const pill = (
    label: string,
    w: number,
    h: number,
    x: number,
    y: number,
    opts: { fill: string; stroke: string; text: string; size: number }
  ): NewSlideElementInput[] => [
    {
      ...base,
      type: 'rect',
      name: `${label} Bg`,
      x,
      y,
      width: w,
      height: h,
      fill: opts.fill,
      stroke: opts.stroke,
      strokeWidth: opts.stroke === 'transparent' ? 0 : Math.max(2, Math.round(3 * u)),
      borderRadius: 999,
    },
    textPiece({
      name: label,
      text: label,
      x,
      y: y + Math.round(h / 2 - opts.size * 0.7),
      width: w,
      height: Math.round(opts.size * 1.4),
      fontSize: opts.size,
      color: opts.text,
    }),
  ];

  if (id === 'swipe-pill') {
    const w = Math.round(260 * u);
    const h = Math.round(72 * u);
    return pill('SWIPE 👉', w, h, W - w - Math.round(64 * u), bottomY, {
      fill: 'transparent',
      stroke: colors.accent,
      text: colors.accent,
      size: Math.round(26 * u),
    });
  }
  if (id === 'next-arrow') {
    const w = Math.round(220 * u);
    const h = Math.round(68 * u);
    return pill('NEXT →', w, h, W - w - Math.round(64 * u), bottomY, {
      fill: 'transparent',
      stroke: colors.ink,
      text: colors.ink,
      size: Math.round(24 * u),
    });
  }
  if (id === 'swipe-minimal') {
    const w = Math.round(340 * u);
    const h = Math.round(68 * u);
    return pill('SWIPE TO READ ⚡', w, h, Math.round((W - w) / 2), bottomY, {
      fill: 'transparent',
      stroke: colors.ink,
      text: colors.ink,
      size: Math.round(22 * u),
    });
  }
  if (id === 'cta-follow') {
    const w = Math.round(460 * u);
    const h = Math.round(84 * u);
    const label = `FOLLOW ${handle.toUpperCase()} ✨`;
    return pill(label, w, h, Math.round((W - w) / 2), bottomY, {
      fill: colors.accent,
      stroke: 'transparent',
      text: '#FFFFFF',
      size: Math.round(26 * u),
    });
  }

  const boxW = Math.min(W - Math.round(160 * u), Math.round(880 * u));
  const boxH = Math.round((id === 'cta-save' ? 300 : 260) * u);
  const boxX = Math.round((W - boxW) / 2);
  const boxY = Math.round(H / 2 + 80 * u);
  const copy =
    id === 'cta-save'
      ? '📌 Simpan post ini untuk nanti!\nBagikan juga ke temanmu yang butuh tips ini.'
      : '💬 Gimana menurutmu?\nTulis pendapatmu di kolom komentar ya! 👇';

  return [
    {
      ...base,
      type: 'rect',
      name: id === 'cta-save' ? 'Kartu Simpan Post' : 'Kartu Komentar',
      x: boxX,
      y: boxY,
      width: boxW,
      height: boxH,
      fill: colors.surface,
      stroke: colors.accent,
      strokeWidth: Math.max(2, Math.round(3 * u)),
      borderRadius: Math.round(36 * u),
    },
    textPiece({
      name: id === 'cta-save' ? 'Teks Simpan Post' : 'Teks Komentar',
      text: copy,
      x: boxX + Math.round(40 * u),
      y: boxY + Math.round(56 * u),
      width: boxW - Math.round(80 * u),
      height: boxH - Math.round(112 * u),
      fontSize: Math.round(32 * u),
      fontWeight: 600,
      lineHeight: 1.4,
      letterSpacing: 0,
      color: colors.ink,
    }),
  ];
}
