import type { CustomThemeVisualStyle } from '@/types/domain';
import type {
  BrandLogoPlacement,
  BrandSnapshot,
  CarouselThemeStyle,
  DeckBrandingConfig,
  FooterBrandingAlign,
  ImageSlideElement,
  LayoutId,
  ShapeSlideElement,
  Slide,
  SlideElement,
  SlideType,
  SvgSlideElement,
  TextSlideElement,
} from '@/types/project';
import type { CanonicalSlideInput } from '@/types/ai';
import {
  blendHexOverBackground,
  getContrastRatio,
  isDarkColor,
  pickReadableAccentColor,
  pickReadableTextColor,
} from '@/utils/color';
import { createId } from '@/utils/id';

export interface LayoutPalette {
  background: string;
  surface: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  ctaBackground: string;
  ctaText: string;
}

export interface LayoutContext {
  width: number;
  height: number;
  slideIndex: number;
  totalSlides: number;
  palette: LayoutPalette;
  headingFont: string;
  bodyFont: string;
  themeStyle?: CarouselThemeStyle;
  customPaletteOverride?: boolean;
  customVisualStyle?: CustomThemeVisualStyle;
  brandName?: string;
  authorName?: string;
  projectTitle?: string;
  deckBranding?: DeckBrandingConfig;
}

export const LAYOUT_DEFINITIONS: Array<{
  id: LayoutId;
  name: string;
  description: string;
  bestFor: SlideType;
}> = [
  { id: 'editorial-cover', name: 'Editorial Cover', description: 'Refined theme-native cover with focal title & swipe cue.', bestFor: 'cover' },
  { id: 'editorial-content', name: 'Editorial Content', description: 'Theme-specific editorial statement, spacing & hierarchy.', bestFor: 'content' },
  { id: 'big-typography', name: 'Big Typography', description: 'Oversized display statement styled per reference theme.', bestFor: 'cover' },
  { id: 'numbered-list', name: 'Numbered List', description: 'Theme-native structured breakdown & checklist.', bestFor: 'list' },
  { id: 'quote', name: 'Quote', description: 'Architectural pull-quote tailored to each theme grammar.', bestFor: 'quote' },
  { id: 'comparison', name: 'Comparison', description: 'Two-part contrast structured natively per theme.', bestFor: 'comparison' },
  { id: 'statistics', name: 'Statistics', description: 'Metric spotlight paired with theme-specific data visuals.', bestFor: 'stats' },
  { id: 'image-text', name: 'Image + Text', description: 'Photo + copy frame (or typographic split until photo added).', bestFor: 'image-text' },
  { id: 'full-image', name: 'Full Image', description: 'Full-bleed uploaded visual (or statement layout until photo added).', bestFor: 'full-image' },
  { id: 'cta-closing', name: 'CTA / Closing', description: 'Reference-faithful closing CTA & creator attribution.', bestFor: 'cta' },
];

function makeText(partial: Partial<TextSlideElement> & { text: string; name: string }): TextSlideElement {
  return {
    id: createId('el'),
    type: partial.type || 'text',
    name: partial.name,
    role: partial.role,
    text: partial.text,
    x: Math.round(partial.x ?? 84),
    y: Math.round(partial.y ?? 120),
    width: Math.round(partial.width ?? 912),
    height: Math.round(partial.height ?? 140),
    rotation: partial.rotation ?? 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 10,
    locked: false,
    hidden: false,
    fontFamily: partial.fontFamily || 'Plus Jakarta Sans',
    fontSize: Math.round(partial.fontSize ?? 36),
    fontWeight: partial.fontWeight ?? 400,
    italic: partial.italic ?? false,
    underline: partial.underline ?? false,
    textAlign: partial.textAlign ?? 'left',
    lineHeight: partial.lineHeight ?? 1.35,
    letterSpacing: partial.letterSpacing ?? 0,
    color: partial.color || '#1F2933',
    backgroundColor: partial.backgroundColor,
    textTransform: partial.textTransform ?? 'none',
    strokeColor: partial.strokeColor,
    strokeWidth: partial.strokeWidth,
    padding: partial.padding,
    borderRadius: partial.borderRadius,
  };
}

function makeShape(
  partial: Partial<ShapeSlideElement> & { type: 'rect' | 'circle' | 'line' | 'divider'; name: string }
): ShapeSlideElement {
  return {
    id: createId('el'),
    type: partial.type,
    name: partial.name,
    role: partial.role ?? 'decor',
    x: Math.round(partial.x ?? 84),
    y: Math.round(partial.y ?? 100),
    width: Math.round(partial.width ?? 200),
    height: Math.round(partial.height ?? 100),
    rotation: partial.rotation ?? 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 2,
    locked: false,
    hidden: false,
    fill: partial.fill ?? '#E5E7EB',
    stroke: partial.stroke ?? 'transparent',
    strokeWidth: partial.strokeWidth ?? 0,
    borderRadius: partial.borderRadius ?? 0,
  };
}

function makeImage(partial: Partial<ImageSlideElement> & { src: string; name: string }): ImageSlideElement {
  return {
    id: createId('el'),
    type: 'image',
    name: partial.name,
    role: partial.role ?? 'media',
    src: partial.src,
    x: Math.round(partial.x ?? 84),
    y: Math.round(partial.y ?? 120),
    width: Math.round(partial.width ?? 912),
    height: Math.round(partial.height ?? 480),
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 3,
    locked: false,
    hidden: false,
    fit: partial.fit ?? 'cover',
    borderRadius: partial.borderRadius ?? 24,
  };
}

function computeAspectLockedSize(
  natW: number | undefined,
  natH: number | undefined,
  maxW: number,
  maxH: number,
  scale: number
): { width: number; height: number } {
  const safeMaxW = Math.max(48, Math.round(maxW * scale));
  const safeMaxH = Math.max(28, Math.round(maxH * scale));
  const srcW = Math.max(1, natW || 240);
  const srcH = Math.max(1, natH || 90);
  const ratio = Math.min(safeMaxW / srcW, safeMaxH / srcH);
  return {
    width: Math.max(24, Math.round(srcW * ratio)),
    height: Math.max(20, Math.round(srcH * ratio)),
  };
}

function makeSvg(
  partial: Partial<SvgSlideElement> & { svgContent: string; name: string }
): SvgSlideElement {
  return {
    id: createId('el'),
    type: 'svg',
    name: partial.name,
    role: partial.role ?? 'decor',
    svgContent: partial.svgContent,
    x: Math.round(partial.x ?? 84),
    y: Math.round(partial.y ?? 100),
    width: Math.round(partial.width ?? 200),
    height: Math.round(partial.height ?? 100),
    rotation: partial.rotation ?? 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 14,
    locked: false,
    hidden: false,
    fill: partial.fill ?? 'transparent',
    stroke: partial.stroke,
  };
}

function makeLogo(
  partial: Partial<ImageSlideElement> & { src: string; name: string }
): ImageSlideElement {
  return {
    id: createId('el'),
    type: 'logo',
    name: partial.name,
    role: 'brand',
    src: partial.src,
    x: Math.round(partial.x ?? 84),
    y: Math.round(partial.y ?? 48),
    width: Math.round(partial.width ?? 140),
    height: Math.round(partial.height ?? 44),
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 28,
    locked: false,
    hidden: false,
    fit: 'contain',
    borderRadius: 0,
  };
}

function toInitialsAndHandle(name?: string): { displayName: string; initials: string; handle: string } {
  const clean = (name || 'Creator').trim() || 'Creator';
  const words = clean.split(/\s+/).filter(Boolean);
  const initials = words.length >= 2 ? `${words[0][0]}${words[1][0]}` : clean.slice(0, 2);
  const slug = clean.toLowerCase().replace(/[^a-z0-9]/g, '');
  const handle = slug || 'carouselstudio';
  return { displayName: clean, initials: initials.toUpperCase(), handle };
}

function splitHeadlineForHighlight(headline: string): { lead: string; highlight: string } | null {
  const words = headline.trim().split(/\s+/).filter(Boolean);
  if (words.length < 3) return null;

  const colonIdx = headline.indexOf(':');
  if (colonIdx > 8 && colonIdx < headline.length - 4) {
    const tail = headline.slice(colonIdx + 1).trim();
    if (tail.length <= 30) {
      return { lead: headline.slice(0, colonIdx + 1).trim(), highlight: tail };
    }
  }

  let take = Math.min(3, Math.max(2, Math.floor(words.length * 0.36)));
  while (take > 1 && words.slice(words.length - take).join(' ').length > 28) {
    take--;
  }
  const splitAt = words.length - take;
  if (splitAt < 1) return null;

  return {
    lead: words.slice(0, splitAt).join(' '),
    highlight: words.slice(splitAt).join(' '),
  };
}

function splitComparisonParts(body: string): [string, string] {
  let parts = body.split(/\r?\n/).filter((p) => p.trim().length > 0);
  if (parts.length < 2 && body) {
    const vsParts = body.split(/\s+vs\.?\s+/i).filter((p) => p.trim().length > 0);
    if (vsParts.length >= 2) {
      parts = vsParts;
    } else {
      const sentences = body.split(/(?<=[.!?])\s+/).filter((p) => p.trim().length > 0);
      if (sentences.length >= 2) {
        const mid = Math.ceil(sentences.length / 2);
        parts = [sentences.slice(0, mid).join(' '), sentences.slice(mid).join(' ')];
      }
    }
  }
  return [
    parts[0] || 'Common pattern: noisy framing with scattered talking points.',
    parts.slice(1).join('\n') || 'Focused pattern: clear single thesis and purposeful hierarchy.',
  ];
}

function countWrappedLines(text: string, charsPerLine: number): number {
  const safeLimit = Math.max(8, Math.floor(charsPerLine));
  return text.split(/\r?\n/).reduce((acc, para) => {
    const trimmed = para.trim();
    if (!trimmed) return acc + 1;
    const words = trimmed.split(/\s+/);
    let lines = 1;
    let col = 0;
    for (const word of words) {
      const wLen = word.length;
      if (col === 0) {
        if (wLen > safeLimit) {
          lines += Math.ceil(wLen / safeLimit) - 1;
          col = wLen % safeLimit || safeLimit;
        } else {
          col = wLen;
        }
      } else if (col + 1 + wLen <= safeLimit) {
        col += 1 + wLen;
      } else {
        lines += 1;
        if (wLen > safeLimit) {
          lines += Math.ceil(wLen / safeLimit) - 1;
          col = wLen % safeLimit || safeLimit;
        } else {
          col = wLen;
        }
      }
    }
    return acc + lines;
  }, 0);
}

export function estimateTextHeight(
  text: string,
  width: number,
  fontSize: number,
  lineHeight: number,
  letterSpacing = 0,
  uppercase = false
): number {
  const clean = (text || '').trim() || ' ';
  const effectiveAdvance =
    fontSize * (uppercase ? 0.6 : 0.54) + (letterSpacing / 1000) * fontSize;
  const rawCharsPerLine = Math.max(8, Math.floor(width / Math.max(4, effectiveAdvance)));
  const conservativeCharsPerLine = Math.max(8, Math.floor(rawCharsPerLine * 0.9));
  const wordLines = countWrappedLines(clean, conservativeCharsPerLine);

  const qeCharsPerLine = Math.max(8, Math.floor(width / (fontSize * 0.52)));
  const qeLines = clean
    .split(/\r?\n/)
    .reduce((acc, line) => acc + Math.max(1, Math.ceil(line.length / qeCharsPerLine)), 0);

  const lines = Math.max(wordLines, qeLines);
  return Math.ceil(lines * fontSize * lineHeight + fontSize * 0.25);
}

export function fitTextBlock(
  text: string,
  width: number,
  maxHeight: number,
  preferredSize: number,
  minSize: number,
  lineHeight: number,
  letterSpacing = 0,
  uppercase = false
): { fontSize: number; height: number } {
  const start = Math.max(minSize, Math.round(preferredSize));
  const floor = Math.max(12, Math.round(minSize));
  const ceiling = Math.max(Math.round(floor * lineHeight + 8), Math.round(maxHeight));

  for (let size = start; size >= floor; size -= 2) {
    const h = estimateTextHeight(text, width, size, lineHeight, letterSpacing, uppercase);
    if (h <= ceiling) {
      return { fontSize: size, height: Math.min(ceiling, Math.max(h, Math.ceil(size * lineHeight))) };
    }
  }

  const minH = estimateTextHeight(text, width, floor, lineHeight, letterSpacing, uppercase);
  return { fontSize: floor, height: minH };
}

export function formatInlineListBreaks(text: string): { formatted: string; isListLike: boolean } {
  const clean = (text || '').replace(/\\n/g, '\n').trim();
  if (!clean) return { formatted: clean, isListLike: false };

  const multilineCount = clean
    .split(/\r?\n/)
    .filter((l) => /^\s*(\d+[.)]|[-•])\s+/.test(l)).length;
  const inlineNumberedCount = (clean.match(/(?:^|\s)\d+[.)]\s+/g) || []).length;
  const inlineBulletCount = (clean.match(/(?:^|\s)[•]\s+/g) || []).length;

  if (multilineCount < 2 && inlineNumberedCount < 2 && inlineBulletCount < 2) {
    return { formatted: clean, isListLike: false };
  }

  let out = clean;
  if (inlineNumberedCount >= 2 && multilineCount < 2) {
    out = out.replace(/\s+(?=\d+[.)]\s+)/g, '\n');
  }
  if (inlineBulletCount >= 2 && multilineCount < 2) {
    out = out.replace(/\s+(?=[•]\s+)/g, '\n');
  }
  return { formatted: out.trim(), isListLike: true };
}

export function extractListPoints(body: string): string[] {
  const cleaned = (body || '').trim();
  if (!cleaned) {
    return [
      'First essential pillar to clarify the objective',
      'Second structured action for consistent execution',
      'Third measurable outcome to review regularly',
    ];
  }

  const byNewline = cleaned
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim())
    .filter(Boolean);
  if (byNewline.length >= 2) return byNewline.slice(0, 4);

  const byInlineNumbers = cleaned
    .split(/(?=(?:^|\s)\d+[.)]\s+)/)
    .map((part) => part.replace(/^\s*\d+[.)]\s*/, '').trim())
    .filter(Boolean);
  if (byInlineNumbers.length >= 2) return byInlineNumbers.slice(0, 4);

  const bySeparator = cleaned
    .split(/[;•]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (bySeparator.length >= 2) return bySeparator.slice(0, 4);

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 1) return [cleaned];

  const merged = [...sentences];
  while (merged.length > 4) {
    let bestIdx = 0;
    let bestLen = Infinity;
    for (let i = 0; i < merged.length - 1; i++) {
      const combinedLen = merged[i].length + merged[i + 1].length;
      if (combinedLen < bestLen) {
        bestLen = combinedLen;
        bestIdx = i;
      }
    }
    merged.splice(bestIdx, 2, `${merged[bestIdx]} ${merged[bestIdx + 1]}`);
  }
  return merged;
}

interface ResolvedSlideMeta {
  themeStyle: CarouselThemeStyle;
  customPaletteOverride?: boolean;
  customVisualStyle?: CustomThemeVisualStyle;
  surfaceColor?: string;
  ctaBgColor?: string;
  ctaTextColor?: string;
  layout: LayoutId;
  width: number;
  height: number;
  scale: number;
  padX: number;
  contentW: number;
  bg: string;
  textMain: string;
  textSub: string;
  accent: string;
  readableAccent: string;
  headingFont: string;
  bodyFont: string;
  slideIndex: number;
  totalSlides: number;
  headline: string;
  body: string;
  supporting: string;
  imagePrompt: string;
  author: { displayName: string; initials: string; handle: string };
  projectTitle: string;
  deckBranding?: DeckBrandingConfig;
  existingImage?: ImageSlideElement;
}

function buildSyncedTopLogoElement(meta: ResolvedSlideMeta): {
  element: ImageSlideElement | null;
  placement: BrandLogoPlacement | null;
  reservedTopY: number;
} {
  const logoSrc = meta.deckBranding?.showLogo !== false ? meta.deckBranding?.logoDataUrl : undefined;
  if (!logoSrc) {
    return { element: null, placement: null, reservedTopY: 0 };
  }
  const placement: BrandLogoPlacement = meta.deckBranding?.logoPlacement || 'top-right';
  if (placement === 'footer') {
    return { element: null, placement, reservedTopY: 0 };
  }

  const { width, padX, scale, deckBranding } = meta;
  const size = computeAspectLockedSize(
    deckBranding?.logoWidth,
    deckBranding?.logoHeight,
    172,
    48,
    scale
  );
  const logoY = Math.round(48 * scale);
  const logoX =
    placement === 'top-left'
      ? padX
      : placement === 'top-center'
        ? Math.round((width - size.width) / 2)
        : width - padX - size.width;

  return {
    element: makeLogo({
      name: 'Brand Logo',
      src: logoSrc,
      x: logoX,
      y: logoY,
      width: size.width,
      height: size.height,
    }),
    placement,
    reservedTopY: logoY + size.height + Math.round(20 * scale),
  };
}

interface FooterBrandingBuildOptions {
  meta: ResolvedSlideMeta;
  defaultText: string;
  footerY: number;
  textColor: string;
  fontSize: number;
  fontWeight: number;
  lineHeight?: number;
  accentBarColor?: string;
  secondaryWidth: number;
  maxWidthLeftRight?: number;
}

function buildSyncedFooterBrandingElements(opts: FooterBrandingBuildOptions): {
  elements: SlideElement[];
  footerAlign: FooterBrandingAlign;
  secondaryX: number;
  secondaryTextAlign: 'left' | 'right';
} {
  const {
    meta,
    defaultText,
    footerY,
    textColor,
    fontSize,
    fontWeight,
    lineHeight = 1.28,
    accentBarColor,
    secondaryWidth,
    maxWidthLeftRight = 0.52,
  } = opts;
  const { width, padX, contentW, scale, bodyFont, deckBranding } = meta;
  const footerAlign: FooterBrandingAlign = deckBranding?.footerAlign || 'left';
  const text = deckBranding?.footerText?.trim() || defaultText;
  const hasFooterLogo = Boolean(
    deckBranding?.showLogo !== false && deckBranding?.logoDataUrl && deckBranding?.logoPlacement === 'footer'
  );

  const logoSize = hasFooterLogo
    ? computeAspectLockedSize(deckBranding?.logoWidth, deckBranding?.logoHeight, 124, 40, scale)
    : null;
  const logoGap = Math.round(14 * scale);
  const barW = accentBarColor ? Math.round(4 * scale) : 0;
  const barGap = accentBarColor ? Math.round(12 * scale) : 0;
  const barOverhead = barW + barGap;
  const logoOverhead = logoSize ? logoSize.width + logoGap : 0;

  const secondaryX = footerAlign === 'right' ? padX : width - padX - secondaryWidth;
  const secondaryTextAlign: 'left' | 'right' = footerAlign === 'right' ? 'left' : 'right';

  const elements: SlideElement[] = [];

  if (footerAlign === 'center') {
    const rawCenterAvail = width - padX * 2 - (secondaryWidth + Math.round(20 * scale)) * 2;
    const clampedZoneW = Math.max(
      Math.round(220 * scale),
      Math.min(Math.round(contentW * 0.44), rawCenterAvail)
    );
    const textAvailW = Math.max(Math.round(120 * scale), clampedZoneW - logoOverhead - barOverhead);
    const fit = fitTextBlock(text, textAvailW, Math.round(58 * scale), fontSize, Math.round(13 * scale), lineHeight);
    const boxH = Math.max(fit.height, logoSize?.height || 0, Math.round(38 * scale));

    if (logoSize && deckBranding?.logoDataUrl) {
      const longestLineLen = text
        .split(/\r?\n/)
        .reduce((m, l) => Math.max(m, l.trim().length), 4);
      const compactTextW = Math.min(
        textAvailW,
        Math.max(Math.round(90 * scale), Math.round(longestLineLen * fit.fontSize * 0.62 + 12 * scale))
      );
      const textFitCompact = fitTextBlock(
        text,
        compactTextW,
        Math.round(58 * scale),
        fontSize,
        Math.round(13 * scale),
        lineHeight
      );
      const pairW = barOverhead + logoSize.width + logoGap + compactTextW;
      const pairLeft = Math.round((width - pairW) / 2);

      elements.push(
        makeLogo({
          name: 'Footer Brand Logo',
          src: deckBranding.logoDataUrl,
          x: pairLeft,
          y: footerY + Math.round((boxH - logoSize.height) / 2),
          width: logoSize.width,
          height: logoSize.height,
        })
      );
      let nextX = pairLeft + logoSize.width + logoGap;
      if (accentBarColor) {
        elements.push(
          makeShape({
            type: 'rect',
            name: 'Footer Accent Bar',
            x: nextX,
            y: footerY + Math.round(2 * scale),
            width: barW,
            height: Math.round(38 * scale),
            fill: accentBarColor,
            borderRadius: 2,
            zIndex: 25,
          })
        );
        nextX += barOverhead;
      }
      elements.push(
        makeText({
          type: 'text',
          name: 'Footer Branding Text',
          role: 'brand',
          text,
          x: nextX,
          y: footerY + Math.round((boxH - textFitCompact.height) / 2),
          width: compactTextW,
          height: textFitCompact.height,
          fontFamily: bodyFont,
          fontSize: textFitCompact.fontSize,
          fontWeight,
          lineHeight,
          textAlign: 'left',
          color: textColor,
          zIndex: 25,
        })
      );
    } else {
      const zoneLeft = Math.round((width - clampedZoneW) / 2);
      elements.push(
        makeText({
          type: 'text',
          name: 'Footer Branding Text',
          role: 'brand',
          text,
          x: zoneLeft,
          y: footerY + Math.round((boxH - fit.height) / 2),
          width: clampedZoneW,
          height: fit.height,
          fontFamily: bodyFont,
          fontSize: fit.fontSize,
          fontWeight,
          lineHeight,
          textAlign: 'center',
          color: textColor,
          zIndex: 25,
        })
      );
    }

    return { elements, footerAlign, secondaryX, secondaryTextAlign };
  }

  const maxBandW = Math.round(contentW * maxWidthLeftRight);
  const textW = Math.max(Math.round(180 * scale), maxBandW - logoOverhead - barOverhead);
  const fit = fitTextBlock(text, textW, Math.round(58 * scale), fontSize, Math.round(13 * scale), lineHeight);
  const boxH = Math.max(fit.height, logoSize?.height || 0, Math.round(38 * scale));

  if (footerAlign === 'right') {
    let rightEdge = width - padX;
    if (logoSize && deckBranding?.logoDataUrl) {
      const logoX = rightEdge - logoSize.width;
      elements.push(
        makeLogo({
          name: 'Footer Brand Logo',
          src: deckBranding.logoDataUrl,
          x: logoX,
          y: footerY + Math.round((boxH - logoSize.height) / 2),
          width: logoSize.width,
          height: logoSize.height,
        })
      );
      rightEdge = logoX - logoGap;
    }
    if (accentBarColor) {
      const barX = rightEdge - barW;
      elements.push(
        makeShape({
          type: 'rect',
          name: 'Footer Accent Bar',
          x: barX,
          y: footerY + Math.round(2 * scale),
          width: barW,
          height: Math.round(38 * scale),
          fill: accentBarColor,
          borderRadius: 2,
          zIndex: 25,
        })
      );
      rightEdge = barX - barGap;
    }
    elements.push(
      makeText({
        type: 'text',
        name: 'Footer Branding Text',
        role: 'brand',
        text,
        x: rightEdge - textW,
        y: footerY + Math.round((boxH - fit.height) / 2),
        width: textW,
        height: fit.height,
        fontFamily: bodyFont,
        fontSize: fit.fontSize,
        fontWeight,
        lineHeight,
        textAlign: 'right',
        color: textColor,
        zIndex: 25,
      })
    );
  } else {
    let leftEdge = padX;
    if (logoSize && deckBranding?.logoDataUrl) {
      elements.push(
        makeLogo({
          name: 'Footer Brand Logo',
          src: deckBranding.logoDataUrl,
          x: leftEdge,
          y: footerY + Math.round((boxH - logoSize.height) / 2),
          width: logoSize.width,
          height: logoSize.height,
        })
      );
      leftEdge += logoSize.width + logoGap;
    }
    if (accentBarColor) {
      elements.push(
        makeShape({
          type: 'rect',
          name: 'Footer Accent Bar',
          x: leftEdge,
          y: footerY + Math.round(2 * scale),
          width: barW,
          height: Math.round(38 * scale),
          fill: accentBarColor,
          borderRadius: 2,
          zIndex: 25,
        })
      );
      leftEdge += barOverhead;
    }
    elements.push(
      makeText({
        type: 'text',
        name: 'Footer Branding Text',
        role: 'brand',
        text,
        x: leftEdge,
        y: footerY + Math.round((boxH - fit.height) / 2),
        width: textW,
        height: fit.height,
        fontFamily: bodyFont,
        fontSize: fit.fontSize,
        fontWeight,
        lineHeight,
        textAlign: 'left',
        color: textColor,
        zIndex: 25,
      })
    );
  }

  return { elements, footerAlign, secondaryX, secondaryTextAlign };
}

function buildHighlightedHeadlineElements(params: {
  headline: string;
  x: number;
  startY: number;
  width: number;
  maxHeight: number;
  preferredSize: number;
  minSize: number;
  headingFont: string;
  textColor: string;
  pillFill: string;
  pillTextColor: string;
  align: 'left' | 'center';
  scale: number;
}): { elements: SlideElement[]; bottomY: number } {
  const {
    headline,
    x,
    startY,
    width,
    maxHeight,
    preferredSize,
    minSize,
    headingFont,
    textColor,
    pillFill,
    pillTextColor,
    align,
    scale,
  } = params;

  const split = splitHeadlineForHighlight(headline);
  if (!split) {
    const singleFit = fitTextBlock(headline, width, maxHeight, preferredSize, minSize, 1.15);
    return {
      elements: [
        makeText({
          type: 'heading',
          name: 'Headline',
          role: 'headline',
          text: headline,
          x,
          y: startY,
          width,
          height: singleFit.height,
          fontFamily: headingFont,
          fontSize: singleFit.fontSize,
          fontWeight: 700,
          textAlign: align,
          lineHeight: 1.15,
          color: textColor,
          zIndex: 12,
        }),
      ],
      bottomY: startY + singleFit.height,
    };
  }

  const leadFit = fitTextBlock(
    split.lead,
    width,
    Math.round(maxHeight * 0.58),
    preferredSize,
    minSize,
    1.15
  );
  const pillMaxW = width;
  const estPillW = Math.min(
    pillMaxW,
    Math.max(
      Math.round(280 * scale),
      Math.round(split.highlight.length * Math.max(minSize, leadFit.fontSize - 2) * 0.64 + 68 * scale)
    )
  );
  const textInsideW = estPillW - Math.round(36 * scale);
  const pillTextFit = fitTextBlock(
    split.highlight,
    textInsideW,
    Math.round(maxHeight * 0.36),
    Math.max(minSize, leadFit.fontSize - 2),
    Math.max(Math.round(20 * scale), minSize - 6),
    1.18
  );

  const pillPadY = Math.round(14 * scale);
  const pillBoxH = pillTextFit.height + pillPadY * 2;
  const pillBoxX = align === 'center' ? Math.round(x + (width - estPillW) / 2) : x;
  const pillY = startY + leadFit.height + Math.round(14 * scale);

  return {
    elements: [
      makeText({
        type: 'heading',
        name: 'Headline Lead',
        role: 'headline',
        text: split.lead,
        x,
        y: startY,
        width,
        height: leadFit.height,
        fontFamily: headingFont,
        fontSize: leadFit.fontSize,
        fontWeight: 700,
        textAlign: align,
        lineHeight: 1.15,
        color: textColor,
        zIndex: 12,
      }),
      makeShape({
        type: 'rect',
        name: 'Headline Highlight Pill',
        x: pillBoxX,
        y: pillY,
        width: estPillW,
        height: pillBoxH,
        fill: pillFill,
        borderRadius: Math.round(16 * scale),
        zIndex: 8,
      }),
      makeText({
        type: 'heading',
        name: 'Headline Highlight Text',
        role: 'headline',
        text: split.highlight,
        x: pillBoxX + Math.round(18 * scale),
        y: pillY + pillPadY,
        width: textInsideW,
        height: pillTextFit.height,
        fontFamily: headingFont,
        fontSize: pillTextFit.fontSize,
        fontWeight: 700,
        textAlign: align,
        lineHeight: 1.18,
        color: pillTextColor,
        zIndex: 12,
      }),
    ],
    bottomY: pillY + pillBoxH,
  };
}

function renderManualPhotoSplitSlide(
  meta: ResolvedSlideMeta,
  chromeEls: SlideElement[],
  topSafeY: number,
  bottomSafeY: number
): SlideElement[] {
  const {
    padX,
    contentW,
    height,
    scale,
    themeStyle,
    bg,
    textMain,
    textSub,
    readableAccent,
    headingFont,
    bodyFont,
    headline,
    body,
    supporting,
    existingImage,
  } = meta;

  if (!existingImage) return chromeEls;

  const isUppercaseHead = themeStyle === 'monochrome-ink' || themeStyle === 'obsidian-swiss';
  const headWeight =
    themeStyle === 'aura-gradient' ? 500 : themeStyle === 'espresso-highlight' ? 700 : 800;
  const mediaY = topSafeY + Math.round(6 * scale);
  const showBottomSupport =
    Boolean(supporting) && !(themeStyle === 'aura-gradient' && supporting.length <= 22);
  const mediaH = Math.round(height * (showBottomSupport ? 0.34 : 0.38));
  const mediaRadius =
    themeStyle === 'monochrome-ink' || themeStyle === 'obsidian-swiss'
      ? 6
      : themeStyle === 'aura-gradient'
        ? 24
        : 18;

  const supportReserve = showBottomSupport ? Math.round(78 * scale) : 0;
  const els: SlideElement[] = [
    ...chromeEls,
    makeImage({
      name: 'Featured Visual',
      role: 'media',
      src: existingImage.src,
      x: padX,
      y: mediaY,
      width: contentW,
      height: mediaH,
      borderRadius: mediaRadius,
      zIndex: 6,
    }),
  ];

  let bodyY: number;
  if (themeStyle === 'espresso-highlight') {
    const res = buildHighlightedHeadlineElements({
      headline,
      x: padX,
      startY: mediaY + mediaH + Math.round(24 * scale),
      width: contentW,
      maxHeight: Math.round(height * 0.16),
      preferredSize: Math.round(40 * scale),
      minSize: Math.round(28 * scale),
      headingFont,
      textColor: textMain,
      pillFill: getContrastRatio('#9E6D41', bg) >= 3.2 ? '#9E6D41' : '#1E1B18',
      pillTextColor: '#FFFFFF',
      align: 'center',
      scale,
    });
    els.push(...res.elements);
    bodyY = res.bottomY + Math.round(16 * scale);
  } else {
    const headY = mediaY + mediaH + Math.round(24 * scale);
    const headlineFit = fitTextBlock(
      headline,
      contentW,
      Math.round(height * 0.14),
      Math.round(44 * scale),
      Math.round(30 * scale),
      1.14,
      0,
      isUppercaseHead
    );
    els.push(
      makeText({
        type: 'heading',
        name: 'Media Headline',
        role: 'headline',
        text: headline,
        x: padX,
        y: headY,
        width: contentW,
        height: headlineFit.height,
        fontFamily: headingFont,
        fontSize: headlineFit.fontSize,
        fontWeight: headWeight,
        textTransform: isUppercaseHead ? 'uppercase' : 'none',
        lineHeight: 1.14,
        color: textMain,
        zIndex: 12,
      })
    );
    bodyY = headY + headlineFit.height + Math.round(16 * scale);
  }

  const bodyText = body || 'Pair your photograph with concise editorial commentary.';
  const bodyFit = fitTextBlock(
    bodyText,
    contentW,
    Math.max(Math.round(80 * scale), bottomSafeY - supportReserve - bodyY - Math.round(12 * scale)),
    Math.round(26 * scale),
    Math.round(19 * scale),
    1.42
  );
  els.push(
    makeText({
      type: 'paragraph',
      name: 'Media Body',
      role: 'body',
      text: bodyText,
      x: padX,
      y: bodyY,
      width: contentW,
      height: bodyFit.height,
      fontFamily: bodyFont,
      fontSize: bodyFit.fontSize,
      textAlign: themeStyle === 'espresso-highlight' ? 'center' : 'left',
      lineHeight: 1.42,
      color: textSub,
      zIndex: 12,
    })
  );

  if (showBottomSupport) {
    const sY = bodyY + bodyFit.height + Math.round(16 * scale);
    const sFit = fitTextBlock(
      supporting,
      contentW,
      Math.max(Math.round(42 * scale), bottomSafeY - sY),
      Math.round(22 * scale),
      Math.round(18 * scale),
      1.35
    );
    els.push(
      makeText({
        type: 'text',
        name: 'Media Supporting Takeaway',
        role: 'supporting',
        text: supporting,
        x: padX,
        y: Math.min(sY, bottomSafeY - sFit.height),
        width: contentW,
        height: sFit.height,
        fontFamily: bodyFont,
        fontSize: sFit.fontSize,
        fontWeight: 600,
        textAlign: themeStyle === 'espresso-highlight' ? 'center' : 'left',
        color: readableAccent,
        zIndex: 12,
      })
    );
  }

  return els;
}

function renderFullBleedManualPhotoSlide(meta: ResolvedSlideMeta): SlideElement[] {
  const {
    width,
    height,
    scale,
    padX,
    contentW,
    themeStyle,
    headingFont,
    bodyFont,
    slideIndex,
    totalSlides,
    headline,
    body,
    supporting,
    author,
    existingImage,
  } = meta;

  if (!existingImage) return [];

  const bottomSafeY = height - Math.round(118 * scale);
  const footerY = height - Math.round(80 * scale);
  const isUppercaseHead = themeStyle === 'monochrome-ink' || themeStyle === 'obsidian-swiss';
  const headWeight =
    themeStyle === 'aura-gradient' ? 500 : themeStyle === 'espresso-highlight' ? 700 : 800;

  const headlineFit = fitTextBlock(
    headline,
    contentW,
    Math.round(height * 0.18),
    Math.round(52 * scale),
    Math.round(34 * scale),
    1.12,
    0,
    isUppercaseHead
  );
  const bodyFit = body
    ? fitTextBlock(body, contentW, Math.round(height * 0.18), Math.round(27 * scale), Math.round(20 * scale), 1.42)
    : { fontSize: Math.round(26 * scale), height: 0 };
  const supportFit = supporting
    ? fitTextBlock(supporting, contentW, Math.round(height * 0.08), Math.round(22 * scale), Math.round(18 * scale), 1.35)
    : { fontSize: Math.round(22 * scale), height: 0 };

  const gapHB = body ? Math.round(16 * scale) : 0;
  const gapBS = supporting ? Math.round(16 * scale) : 0;
  const totalStackH = headlineFit.height + gapHB + bodyFit.height + gapBS + supportFit.height;
  const stackTopY = Math.max(Math.round(height * 0.44), bottomSafeY - Math.round(16 * scale) - totalStackH);
  const scrimY = Math.min(Math.round(height * 0.42), stackTopY - Math.round(48 * scale));

  const els: SlideElement[] = [
    makeImage({
      name: 'Full Bleed Image',
      role: 'media',
      src: existingImage.src,
      x: 0,
      y: 0,
      width,
      height,
      borderRadius: 0,
      zIndex: 1,
    }),
    makeShape({
      type: 'rect',
      name: 'Bottom Scrim Overlay',
      x: 0,
      y: scrimY,
      width,
      height: height - scrimY,
      fill: '#0F172A',
      opacity: 0.82,
      zIndex: 4,
    }),
    makeText({
      type: 'heading',
      name: 'Overlay Headline',
      role: 'headline',
      text: headline,
      x: padX,
      y: stackTopY,
      width: contentW,
      height: headlineFit.height,
      fontFamily: headingFont,
      fontSize: headlineFit.fontSize,
      fontWeight: headWeight,
      textTransform: isUppercaseHead ? 'uppercase' : 'none',
      lineHeight: 1.12,
      color: '#FFFFFF',
      zIndex: 12,
    }),
  ];

  let cursorY = stackTopY + headlineFit.height + gapHB;
  if (body) {
    els.push(
      makeText({
        type: 'paragraph',
        name: 'Overlay Body',
        role: 'body',
        text: body,
        x: padX,
        y: cursorY,
        width: contentW,
        height: bodyFit.height,
        fontFamily: bodyFont,
        fontSize: bodyFit.fontSize,
        lineHeight: 1.42,
        color: '#E2E8F0',
        zIndex: 12,
      })
    );
    cursorY += bodyFit.height + gapBS;
  }

  if (supporting) {
    els.push(
      makeText({
        type: 'text',
        name: 'Overlay Supporting',
        role: 'supporting',
        text: supporting,
        x: padX,
        y: cursorY,
        width: contentW,
        height: supportFit.height,
        fontFamily: bodyFont,
        fontSize: supportFit.fontSize,
        fontWeight: 600,
        color: '#F8FAFC',
        zIndex: 12,
      })
    );
  }

  const topLogo = buildSyncedTopLogoElement(meta);
  const counterW = Math.round(130 * scale);
  const footer = buildSyncedFooterBrandingElements({
    meta,
    defaultText: `@${author.handle}`,
    footerY,
    textColor: '#E2E8F0',
    fontSize: Math.round(18 * scale),
    fontWeight: 600,
    secondaryWidth: counterW,
  });

  if (topLogo.element) {
    els.push(topLogo.element);
  }
  els.push(
    ...footer.elements,
    makeText({
      type: 'text',
      name: 'Slide Counter',
      role: 'badge',
      text: `${String(slideIndex + 1).padStart(2, '0')} / ${String(Math.max(totalSlides, 1)).padStart(2, '0')}`,
      x: footer.secondaryX,
      y: footerY + Math.round(4 * scale),
      width: counterW,
      height: Math.round(32 * scale),
      fontFamily: bodyFont,
      fontSize: Math.round(18 * scale),
      fontWeight: 600,
      textAlign: footer.secondaryTextAlign,
      color: '#E2E8F0',
      zIndex: 25,
    })
  );

  return els;
}

// ============================================================================
// BUILDER 1 — REFERENCE 1: MONOCHROME INK (B&W MICROBLOG EDITORIAL)
// ============================================================================
function buildMonochromeInkSlide(meta: ResolvedSlideMeta): SlideElement[] {
  const {
    layout,
    width,
    height,
    scale,
    padX,
    contentW,
    bg,
    textMain,
    textSub,
    headingFont,
    bodyFont,
    slideIndex,
    headline,
    body,
    supporting,
    author,
    projectTitle,
    existingImage,
  } = meta;

  if (layout === 'full-image' && existingImage) {
    return renderFullBleedManualPhotoSlide(meta);
  }

  const dark = isDarkColor(bg);
  const slideTwoDigit = String(slideIndex + 1).padStart(2, '0');
  const headerY = Math.round(52 * scale);
  const topLogo = buildSyncedTopLogoElement(meta);
  const hasCustomFooter =
    Boolean(meta.deckBranding?.footerText?.trim()) ||
    Boolean(meta.deckBranding?.footerAlign && meta.deckBranding.footerAlign !== 'left') ||
    Boolean(
      meta.deckBranding?.showLogo !== false &&
        meta.deckBranding?.logoDataUrl &&
        meta.deckBranding.logoPlacement === 'footer'
    );

  const isCtaWithCustomFooter = layout === 'cta-closing' && hasCustomFooter;
  const footerY = height - Math.round(88 * scale);
  const topSafeY = Math.max(Math.round(112 * scale), topLogo.reservedTopY);
  const bottomSafeY = isCtaWithCustomFooter
    ? height - Math.round(158 * scale)
    : height - Math.round(122 * scale);

  const chromeEls: SlideElement[] = [];
  if (topLogo.element) {
    chromeEls.push(topLogo.element);
  }

  const headerTitleText = `Microblog | ${projectTitle}`;
  if (topLogo.placement !== 'top-left') {
    const titleMaxW = topLogo.placement === 'top-center' ? Math.round(contentW * 0.34) : Math.round(contentW * 0.64);
    const titleFit = fitTextBlock(headerTitleText, titleMaxW, Math.round(48 * scale), Math.round(17 * scale), Math.round(13 * scale), 1.25);
    chromeEls.push(
      makeText({
        type: 'text',
        name: 'Microblog Header Title',
        role: 'brand',
        text: headerTitleText,
        x: padX,
        y: headerY,
        width: titleMaxW,
        height: titleFit.height,
        fontFamily: bodyFont,
        fontSize: titleFit.fontSize,
        fontWeight: 700,
        lineHeight: 1.25,
        color: textMain,
        opacity: 0.78,
        zIndex: 25,
      })
    );
  }

  if (topLogo.placement !== 'top-right') {
    const handleW = topLogo.placement === 'top-center' ? Math.round(contentW * 0.30) : Math.round(contentW * 0.34);
    chromeEls.push(
      makeText({
        type: 'text',
        name: 'Microblog Header Handle',
        role: 'brand',
        text: `@${author.handle}`,
        x: width - padX - handleW,
        y: headerY,
        width: handleW,
        height: Math.round(28 * scale),
        fontFamily: bodyFont,
        fontSize: Math.round(17 * scale),
        fontWeight: 600,
        textAlign: 'right',
        color: textSub,
        zIndex: 25,
      })
    );
  }

  if (layout === 'cta-closing' && !hasCustomFooter) {
    const actionLabels = ['Like ↓', 'Comment ↓', 'Share ↓', 'Save ↘'];
    const colW = Math.round(contentW / 4);
    actionLabels.forEach((lbl, idx) => {
      chromeEls.push(
        makeText({
          type: 'text',
          name: `Action Cue ${idx + 1}`,
          role: 'badge',
          text: lbl,
          x: padX + idx * colW,
          y: height - Math.round(76 * scale),
          width: colW,
          height: Math.round(30 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(18 * scale),
          fontWeight: 600,
          textAlign: idx === 3 ? 'right' : 'left',
          color: textSub,
          zIndex: 25,
        })
      );
    });
  } else {
    if (isCtaWithCustomFooter) {
      const actionLabels = ['Like ↓', 'Comment ↓', 'Share ↓', 'Save ↘'];
      const colW = Math.round(contentW / 4);
      actionLabels.forEach((lbl, idx) => {
        chromeEls.push(
          makeText({
            type: 'text',
            name: `Action Cue ${idx + 1}`,
            role: 'badge',
            text: lbl,
            x: padX + idx * colW,
            y: height - Math.round(134 * scale),
            width: colW,
            height: Math.round(28 * scale),
            fontFamily: bodyFont,
            fontSize: Math.round(16 * scale),
            fontWeight: 600,
            textAlign: idx === 3 ? 'right' : 'left',
            color: textSub,
            zIndex: 25,
          })
        );
      });
    }

    const secondaryW = Math.round(90 * scale);
    const footer = buildSyncedFooterBrandingElements({
      meta,
      defaultText: `${author.displayName}\nContent Creator`,
      footerY: footerY - Math.round(4 * scale),
      textColor: textMain,
      fontSize: Math.round(17 * scale),
      fontWeight: 600,
      lineHeight: 1.24,
      accentBarColor: textMain,
      secondaryWidth: secondaryW,
      maxWidthLeftRight: 0.6,
    });
    chromeEls.push(
      ...footer.elements,
      makeText({
        type: 'text',
        name: 'Monochrome Index Stamp',
        role: 'badge',
        text: slideTwoDigit,
        x: footer.secondaryX,
        y: footerY + Math.round(4 * scale),
        width: secondaryW,
        height: Math.round(34 * scale),
        fontFamily: bodyFont,
        fontSize: Math.round(22 * scale),
        fontWeight: 800,
        textAlign: footer.secondaryTextAlign,
        color: textMain,
        zIndex: 25,
      })
    );
  }

  if (layout === 'image-text' && existingImage) {
    return renderManualPhotoSplitSlide(meta, chromeEls, topSafeY, bottomSafeY);
  }

  switch (layout) {
    case 'editorial-cover': {
      const coverW = Math.round(contentW * 0.78);
      const headlineFit = fitTextBlock(
        headline,
        coverW,
        Math.round(height * 0.36),
        Math.round(74 * scale),
        Math.round(42 * scale),
        1.03,
        0,
        true
      );
      const pillText = supporting || 'AND YOUR SUBTITLE HERE';
      const maxPillW = Math.min(contentW, Math.max(Math.round(260 * scale), Math.round(pillText.length * 14 * scale + 52 * scale)));
      const pillFit = fitTextBlock(
        pillText,
        maxPillW - Math.round(28 * scale),
        Math.round(120 * scale),
        Math.round(21 * scale),
        Math.round(18 * scale),
        1.25,
        40,
        true
      );
      const invBg = textMain;
      const invFg = pickReadableTextColor(invBg, '#111111', '#FFFFFF');
      const stripH = pillFit.height + Math.round(18 * scale);

      const showCoverLead = Boolean(body) || !supporting;
      const leadCopy = body || 'Swipe through to explore the complete narrative step by step.';
      const headY = topSafeY + Math.round(76 * scale);
      const stripY = headY + headlineFit.height + Math.round(24 * scale);
      const bodyY = stripY + stripH + Math.round(26 * scale);
      const bodyFit = showCoverLead
        ? fitTextBlock(
            leadCopy,
            coverW,
            Math.max(Math.round(84 * scale), bottomSafeY - bodyY - Math.round(12 * scale)),
            Math.round(27 * scale),
            Math.round(20 * scale),
            1.42
          )
        : null;

      const coverEls: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Cover Bold Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: headY,
          width: coverW,
          height: headlineFit.height,
          fontFamily: headingFont,
          fontSize: headlineFit.fontSize,
          fontWeight: 800,
          textTransform: 'uppercase',
          lineHeight: 1.03,
          color: textMain,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Monochrome Subtitle Strip',
          x: padX,
          y: stripY,
          width: maxPillW,
          height: stripH,
          fill: invBg,
          borderRadius: 3,
          zIndex: 8,
        }),
        makeText({
          type: 'text',
          name: 'Monochrome Subtitle Pill',
          role: 'supporting',
          text: pillText,
          x: padX + Math.round(14 * scale),
          y: stripY + Math.round(9 * scale),
          width: maxPillW - Math.round(28 * scale),
          height: pillFit.height,
          fontFamily: bodyFont,
          fontSize: pillFit.fontSize,
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: 40,
          lineHeight: 1.25,
          color: invFg,
          zIndex: 12,
        }),
      ];

      if (showCoverLead && bodyFit) {
        coverEls.push(
          makeText({
            type: 'paragraph',
            name: 'Cover Lead Copy',
            role: 'body',
            text: leadCopy,
            x: padX,
            y: bodyY,
            width: coverW,
            height: bodyFit.height,
            fontFamily: bodyFont,
            fontSize: bodyFit.fontSize,
            lineHeight: 1.42,
            color: textSub,
            zIndex: 12,
          })
        );
      }

      return coverEls;
    }

    case 'big-typography':
    case 'full-image': {
      // Ref 1 Slide 06: Centered stark B&W high-contrast statement
      const stmtW = Math.round(contentW * 0.9);
      const stmtX = Math.round((width - stmtW) / 2);
      const headlineFit = fitTextBlock(
        headline,
        stmtW,
        Math.round(height * 0.36),
        Math.round(68 * scale),
        Math.round(40 * scale),
        1.08,
        0,
        true
      );
      const bodyFit = body
        ? fitTextBlock(body, Math.round(contentW * 0.78), Math.round(height * 0.2), Math.round(27 * scale), Math.round(20 * scale), 1.42)
        : { fontSize: Math.round(26 * scale), height: 0 };
      const supportReserve = supporting ? Math.round(64 * scale) : 0;
      const totalH = headlineFit.height + (body ? Math.round(24 * scale) + bodyFit.height : 0) + supportReserve;
      const startY = topSafeY + Math.max(Math.round(24 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Monochrome Center Statement',
          role: 'headline',
          text: headline,
          x: stmtX,
          y: startY,
          width: stmtW,
          height: headlineFit.height,
          fontFamily: headingFont,
          fontSize: headlineFit.fontSize,
          fontWeight: 800,
          textTransform: 'uppercase',
          textAlign: 'center',
          lineHeight: 1.08,
          color: textMain,
          zIndex: 12,
        }),
      ];

      let cursorY = startY + headlineFit.height + Math.round(24 * scale);
      if (body) {
        const bw = Math.round(contentW * 0.78);
        els.push(
          makeText({
            type: 'paragraph',
            name: 'Monochrome Center Body',
            role: 'body',
            text: body,
            x: Math.round((width - bw) / 2),
            y: cursorY,
            width: bw,
            height: bodyFit.height,
            fontFamily: bodyFont,
            fontSize: bodyFit.fontSize,
            textAlign: 'center',
            lineHeight: 1.42,
            color: textSub,
            zIndex: 12,
          })
        );
        cursorY += bodyFit.height + Math.round(20 * scale);
      }
      if (supporting) {
        const sFit = fitTextBlock(supporting, contentW, Math.max(Math.round(40 * scale), bottomSafeY - cursorY), Math.round(22 * scale), Math.round(18 * scale), 1.35);
        els.push(
          makeText({
            type: 'text',
            name: 'Monochrome Center Supporting',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: Math.min(cursorY, bottomSafeY - sFit.height),
            width: contentW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 700,
            textAlign: 'center',
            color: textMain,
            zIndex: 12,
          })
        );
      }
      return els;
    }

    case 'quote': {
      // Ref 1 Slide 08: Left-aligned bold uppercase statement on dark black canvas
      const qW = Math.round(contentW * 0.8);
      const headlineFit = fitTextBlock(
        headline,
        qW,
        Math.round(height * 0.34),
        Math.round(58 * scale),
        Math.round(36 * scale),
        1.1,
        0,
        true
      );
      const bodyText = body || supporting || 'Calm conviction speaks louder than empty noise.';
      const bodyFit = fitTextBlock(bodyText, qW, Math.round(height * 0.22), Math.round(27 * scale), Math.round(20 * scale), 1.44);
      const supportReserve = body && supporting ? Math.round(64 * scale) : 0;
      const totalH = headlineFit.height + Math.round(22 * scale) + bodyFit.height + supportReserve;
      const startY = topSafeY + Math.max(Math.round(24 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Monochrome Quote Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY,
          width: qW,
          height: headlineFit.height,
          fontFamily: headingFont,
          fontSize: headlineFit.fontSize,
          fontWeight: 800,
          textTransform: 'uppercase',
          lineHeight: 1.1,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Monochrome Quote Body',
          role: 'body',
          text: bodyText,
          x: padX,
          y: startY + headlineFit.height + Math.round(22 * scale),
          width: qW,
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          lineHeight: 1.44,
          color: textSub,
          zIndex: 12,
        }),
      ];
      if (body && supporting) {
        const sY = startY + headlineFit.height + Math.round(22 * scale) + bodyFit.height + Math.round(18 * scale);
        const sFit = fitTextBlock(supporting, qW, Math.max(Math.round(42 * scale), bottomSafeY - sY), Math.round(21 * scale), Math.round(18 * scale), 1.35);
        els.push(
          makeText({
            type: 'text',
            name: 'Monochrome Quote Note',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: Math.min(sY, bottomSafeY - sFit.height),
            width: qW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 700,
            color: textMain,
            zIndex: 12,
          })
        );
      }
      return els;
    }

    case 'numbered-list': {
      // Aligned, crisp bulleted list positioned cleanly without excessive vertical gaps
      const points = extractListPoints(body);
      const listW = Math.round(contentW * 0.88);
      const listX = padX;
      const headlineFit = fitTextBlock(headline, listW, Math.round(height * 0.16), Math.round(52 * scale), Math.round(34 * scale), 1.08, 0, true);
      const dotSize = Math.round(30 * scale);
      const textX = listX + dotSize + Math.round(16 * scale);
      const itemW = listW - dotSize - Math.round(16 * scale);

      const supportFit = supporting
        ? fitTextBlock(supporting, listW, Math.round(height * 0.1), Math.round(22 * scale), Math.round(18 * scale), 1.35)
        : null;

      const rowFits = points.map((pt) =>
        fitTextBlock(pt, itemW, Math.round(118 * scale), Math.round(25 * scale), Math.round(19 * scale), 1.38)
      );
      const rowGap = Math.round(18 * scale);
      const listBlockH = rowFits.reduce((sum, f) => sum + Math.max(dotSize, f.height) + rowGap, -rowGap);
      const totalH =
        headlineFit.height +
        Math.round(26 * scale) +
        listBlockH +
        (supportFit ? Math.round(24 * scale) + supportFit.height : 0);

      const startY =
        topSafeY + Math.max(Math.round(16 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Monochrome Recap Headline',
          role: 'headline',
          text: headline,
          x: listX,
          y: startY,
          width: listW,
          height: headlineFit.height,
          fontFamily: headingFont,
          fontSize: headlineFit.fontSize,
          fontWeight: 800,
          textTransform: 'uppercase',
          lineHeight: 1.08,
          color: textMain,
          zIndex: 12,
        }),
      ];

      let rowY = startY + headlineFit.height + Math.round(26 * scale);
      points.forEach((pt, idx) => {
        const itemFit = rowFits[idx];
        const rowH = Math.max(dotSize, itemFit.height);
        els.push(
          makeShape({
            type: 'circle',
            name: `Monochrome List Dot ${idx + 1}`,
            x: listX,
            y: rowY + Math.round(3 * scale),
            width: dotSize,
            height: dotSize,
            fill: textMain,
            zIndex: 8,
          }),
          makeText({
            type: 'text',
            name: `Monochrome List Index ${idx + 1}`,
            role: 'badge',
            text: String(idx + 1),
            x: listX,
            y: rowY + Math.round(5 * scale),
            width: dotSize,
            height: Math.round(24 * scale),
            fontFamily: bodyFont,
            fontSize: Math.round(16 * scale),
            fontWeight: 700,
            textAlign: 'center',
            color: pickReadableTextColor(textMain, '#111111', '#FFFFFF'),
            zIndex: 12,
          }),
          makeText({
            type: 'paragraph',
            name: `List Item ${idx + 1}`,
            role: 'body',
            text: pt,
            x: textX,
            y: rowY,
            width: itemW,
            height: itemFit.height,
            fontFamily: bodyFont,
            fontSize: itemFit.fontSize,
            fontWeight: 500,
            lineHeight: 1.38,
            color: textSub,
            zIndex: 12,
          })
        );
        rowY += rowH + rowGap;
      });

      if (supporting && supportFit) {
        els.push(
          makeText({
            type: 'text',
            name: 'Monochrome List Supporting',
            role: 'supporting',
            text: supporting,
            x: listX,
            y: Math.min(rowY + Math.round(6 * scale), bottomSafeY - supportFit.height),
            width: listW,
            height: supportFit.height,
            fontFamily: bodyFont,
            fontSize: supportFit.fontSize,
            fontWeight: 700,
            color: textMain,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'comparison': {
      // Monochrome stacked stark contrast blocks: Black Block vs Crisp Bordered White Block
      const [topCopy, botCopy] = splitComparisonParts(body);
      const headY = topSafeY + Math.round(18 * scale);
      const headlineFit = fitTextBlock(headline, contentW, Math.round(height * 0.14), Math.round(46 * scale), Math.round(32 * scale), 1.1, 0, true);
      const supportReserve = supporting ? Math.round(70 * scale) : 0;
      const stackStartY = headY + headlineFit.height + Math.round(24 * scale);
      const stackGap = Math.round(22 * scale);
      const blockH = Math.max(Math.round(180 * scale), Math.floor((bottomSafeY - supportReserve - stackStartY - stackGap - Math.round(10 * scale)) / 2));

      const topTextW = contentW - Math.round(48 * scale);
      const topFit = fitTextBlock(topCopy, topTextW, blockH - Math.round(72 * scale), Math.round(26 * scale), Math.round(19 * scale), 1.4);
      const botFit = fitTextBlock(botCopy, topTextW, blockH - Math.round(72 * scale), Math.round(26 * scale), Math.round(19 * scale), 1.4);

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Monochrome Comparison Title',
          role: 'headline',
          text: headline,
          x: padX,
          y: headY,
          width: contentW,
          height: headlineFit.height,
          fontFamily: headingFont,
          fontSize: headlineFit.fontSize,
          fontWeight: 800,
          textTransform: 'uppercase',
          lineHeight: 1.1,
          color: textMain,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Dark Contrast Block',
          x: padX,
          y: stackStartY,
          width: contentW,
          height: blockH,
          fill: '#141414',
          stroke: '#FFFFFF',
          strokeWidth: dark ? 1.5 : 0,
          borderRadius: 6,
          zIndex: 6,
        }),
        makeText({
          type: 'text',
          name: 'Contrast Label A',
          role: 'kicker',
          text: 'COMMON TRAP',
          x: padX + Math.round(24 * scale),
          y: stackStartY + Math.round(20 * scale),
          width: topTextW,
          height: Math.round(28 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(18 * scale),
          fontWeight: 700,
          letterSpacing: 90,
          color: '#A1A1AA',
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Left Comparison Copy',
          role: 'body',
          text: topCopy,
          x: padX + Math.round(24 * scale),
          y: stackStartY + Math.round(54 * scale),
          width: topTextW,
          height: topFit.height,
          fontFamily: bodyFont,
          fontSize: topFit.fontSize,
          lineHeight: 1.4,
          color: '#F8FAFC',
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Light Contrast Block',
          x: padX,
          y: stackStartY + blockH + stackGap,
          width: contentW,
          height: blockH,
          fill: '#FFFFFF',
          stroke: '#111111',
          strokeWidth: 2,
          borderRadius: 6,
          zIndex: 6,
        }),
        makeText({
          type: 'text',
          name: 'Contrast Label B',
          role: 'kicker',
          text: 'BETTER SHIFT',
          x: padX + Math.round(24 * scale),
          y: stackStartY + blockH + stackGap + Math.round(20 * scale),
          width: topTextW,
          height: Math.round(28 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(18 * scale),
          fontWeight: 800,
          letterSpacing: 90,
          color: '#111111',
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Right Comparison Copy',
          role: 'body',
          text: botCopy,
          x: padX + Math.round(24 * scale),
          y: stackStartY + blockH + stackGap + Math.round(54 * scale),
          width: topTextW,
          height: botFit.height,
          fontFamily: bodyFont,
          fontSize: botFit.fontSize,
          fontWeight: 600,
          lineHeight: 1.4,
          color: '#111111',
          zIndex: 12,
        }),
      ];

      if (supporting) {
        const sY = stackStartY + blockH * 2 + stackGap + Math.round(18 * scale);
        const sFit = fitTextBlock(supporting, contentW, Math.max(Math.round(40 * scale), bottomSafeY - sY), Math.round(21 * scale), Math.round(18 * scale), 1.35);
        els.push(
          makeText({
            type: 'text',
            name: 'Monochrome Comparison Note',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: Math.min(sY, bottomSafeY - sFit.height),
            width: contentW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 700,
            color: textMain,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'statistics': {
      const statMatch = headline.match(/([\d.,]+%|\d+[xX+]?)/);
      const statNumber = statMatch ? statMatch[1] : '84%';
      const leftW = Math.round(contentW * 0.36);
      const rightX = padX + leftW + Math.round(32 * scale);
      const rightW = contentW - leftW - Math.round(32 * scale);
      const midY = topSafeY + Math.round(64 * scale);

      const numFit = fitTextBlock(statNumber, leftW, Math.round(height * 0.24), Math.round(98 * scale), Math.round(58 * scale), 1.0);
      const headFit = fitTextBlock(headline, rightW, Math.round(height * 0.22), Math.round(44 * scale), Math.round(30 * scale), 1.1, 0, true);
      const bodyText = body || 'Clear high-contrast numbers establish conviction immediately.';
      const bodyFit = fitTextBlock(bodyText, rightW, Math.round(height * 0.24), Math.round(25 * scale), Math.round(19 * scale), 1.42);
      const barY = midY + headFit.height + Math.round(20 * scale) + bodyFit.height + Math.round(28 * scale);

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Monochrome Big Metric',
          role: 'badge',
          text: statNumber,
          x: padX,
          y: midY,
          width: leftW,
          height: numFit.height,
          fontFamily: headingFont,
          fontSize: numFit.fontSize,
          fontWeight: 800,
          lineHeight: 1.0,
          color: textMain,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Monochrome Stat Accent',
          x: padX,
          y: midY + numFit.height + Math.round(16 * scale),
          width: Math.round(80 * scale),
          height: Math.round(6 * scale),
          fill: textMain,
          borderRadius: 2,
          zIndex: 8,
        }),
        makeText({
          type: 'heading',
          name: 'Monochrome Stat Headline',
          role: 'headline',
          text: headline,
          x: rightX,
          y: midY,
          width: rightW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          textTransform: 'uppercase',
          lineHeight: 1.1,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Monochrome Stat Body',
          role: 'body',
          text: bodyText,
          x: rightX,
          y: midY + headFit.height + Math.round(20 * scale),
          width: rightW,
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          lineHeight: 1.42,
          color: textSub,
          zIndex: 12,
        }),
      ];

      [0.86, 0.58].forEach((ratioW, idx) => {
        const yPos = barY + idx * Math.round(28 * scale);
        if (yPos + Math.round(16 * scale) <= bottomSafeY) {
          els.push(
            makeShape({
              type: 'rect',
              name: `Monochrome Bar Track ${idx + 1}`,
              x: rightX,
              y: yPos,
              width: rightW,
              height: Math.round(16 * scale),
              fill: dark ? '#27272A' : '#E5E5E5',
              borderRadius: 3,
              zIndex: 6,
            }),
            makeShape({
              type: 'rect',
              name: `Monochrome Bar Value ${idx + 1}`,
              x: rightX,
              y: yPos,
              width: Math.round(rightW * ratioW),
              height: Math.round(16 * scale),
              fill: textMain,
              borderRadius: 3,
              zIndex: 8,
            })
          );
        }
      });

      return els;
    }

    case 'cta-closing': {
      // Ref 1 Slide 10: Centered uppercase headline + black pill strip + creator byline + body + 4 action cues
      const headlineFit = fitTextBlock(headline, contentW, Math.round(height * 0.24), Math.round(62 * scale), Math.round(38 * scale), 1.08, 0, true);
      const ctaLabel = supporting || 'THIS IS CTA SLIDE';
      const maxPillW = Math.min(contentW, Math.max(Math.round(300 * scale), Math.round(ctaLabel.length * 14 * scale + 64 * scale)));
      const pillFit = fitTextBlock(ctaLabel, maxPillW - Math.round(36 * scale), Math.round(height * 0.14), Math.round(22 * scale), Math.round(18 * scale), 1.32, 30, ctaLabel.length <= 40);
      const boxH = pillFit.height + Math.round(20 * scale);
      const invBg = textMain;
      const invFg = pickReadableTextColor(invBg, '#111111', '#FFFFFF');
      const bodyCopy = body || 'Save and share this carousel if it sparked a useful shift.';
      const bodyFit = fitTextBlock(bodyCopy, contentW - Math.round(64 * scale), Math.round(height * 0.2), Math.round(25 * scale), Math.round(19 * scale), 1.42);
      const bylineH = Math.round(42 * scale);

      const totalH = headlineFit.height + Math.round(22 * scale) + boxH + Math.round(24 * scale) + bylineH + Math.round(18 * scale) + bodyFit.height;
      const startY = topSafeY + Math.max(Math.round(20 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));
      const boxY = startY + headlineFit.height + Math.round(22 * scale);
      const bylineY = boxY + boxH + Math.round(24 * scale);
      const bodyY = bylineY + bylineH + Math.round(18 * scale);

      return [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'CTA Bold Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY,
          width: contentW,
          height: headlineFit.height,
          fontFamily: headingFont,
          fontSize: headlineFit.fontSize,
          fontWeight: 800,
          textTransform: 'uppercase',
          textAlign: 'center',
          lineHeight: 1.08,
          color: textMain,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'CTA Monochrome Strip',
          x: Math.round((width - maxPillW) / 2),
          y: boxY,
          width: maxPillW,
          height: boxH,
          fill: invBg,
          borderRadius: 4,
          zIndex: 8,
        }),
        makeText({
          type: 'text',
          name: 'CTA Strip Label',
          role: 'supporting',
          text: ctaLabel,
          x: Math.round((width - (maxPillW - Math.round(36 * scale))) / 2),
          y: boxY + Math.round(10 * scale),
          width: maxPillW - Math.round(36 * scale),
          height: pillFit.height,
          fontFamily: bodyFont,
          fontSize: pillFit.fontSize,
          fontWeight: 700,
          textTransform: ctaLabel.length <= 40 ? 'uppercase' : 'none',
          letterSpacing: ctaLabel.length <= 40 ? 30 : 0,
          textAlign: 'center',
          lineHeight: 1.32,
          color: invFg,
          zIndex: 12,
        }),
        makeText({
          type: 'text',
          name: 'CTA Center Byline',
          role: 'brand',
          text: `${author.displayName}  •  Content Creator`,
          x: padX,
          y: bylineY,
          width: contentW,
          height: bylineH,
          fontFamily: bodyFont,
          fontSize: Math.round(19 * scale),
          fontWeight: 700,
          textAlign: 'center',
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'CTA Body Copy',
          role: 'body',
          text: bodyCopy,
          x: padX + Math.round(32 * scale),
          y: bodyY,
          width: contentW - Math.round(64 * scale),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          textAlign: 'center',
          lineHeight: 1.42,
          color: textSub,
          zIndex: 12,
        }),
      ];
    }

    case 'editorial-content':
    case 'image-text':
    default: {
      // Cycles Reference 1 poses across slides:
      // Pose A (dark & right-aligned, Ref 1 Slide 04)
      // Pose B (light & centered, Ref 1 Slide 07)
      // Pose C (long editorial column, Ref 1 Slide 05)
      // Pose D (classic left-aligned with open right space, Ref 1 Slides 02 & 03)
      const bodyText = body || 'Write one sharp explanation here and leave deliberate breathing space.';
      const useRightPose = dark && (slideIndex % 2 === 1 || layout === 'image-text');
      const useCenterPose = !dark && (slideIndex % 3 === 2 || layout === 'image-text');
      const useWideDensePose = !useRightPose && !useCenterPose && bodyText.length > 180;

      if (useRightPose) {
        const rightW = Math.round(contentW * 0.82);
        const rightX = width - padX - rightW;
        const headFit = fitTextBlock(headline, rightW, Math.round(height * 0.24), Math.round(58 * scale), Math.round(36 * scale), 1.06, 0, true);
        const sFit = supporting
          ? fitTextBlock(supporting, rightW, Math.round(height * 0.12), Math.round(23 * scale), Math.round(18 * scale), 1.35)
          : null;
        const sBlockH = sFit ? Math.round(14 * scale) + sFit.height : 0;
        const bodyW = Math.round(contentW * 0.72);
        const bodyX = width - padX - bodyW;
        const bodyMaxH = Math.max(Math.round(90 * scale), bottomSafeY - topSafeY - headFit.height - sBlockH - Math.round(48 * scale));
        const bodyFit = fitTextBlock(bodyText, bodyW, bodyMaxH, Math.round(28 * scale), Math.round(20 * scale), 1.44);
        const totalH = headFit.height + sBlockH + Math.round(20 * scale) + bodyFit.height;
        const startY = topSafeY + Math.max(Math.round(20 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

        const els: SlideElement[] = [
          ...chromeEls,
          makeText({
            type: 'heading',
            name: 'Monochrome Right Headline',
            role: 'headline',
            text: headline,
            x: rightX,
            y: startY,
            width: rightW,
            height: headFit.height,
            fontFamily: headingFont,
            fontSize: headFit.fontSize,
            fontWeight: 800,
            textTransform: 'uppercase',
            textAlign: 'right',
            lineHeight: 1.06,
            color: textMain,
            zIndex: 12,
          }),
        ];
        let bodyY = startY + headFit.height + Math.round(20 * scale);
        if (sFit) {
          const sY = startY + headFit.height + Math.round(14 * scale);
          els.push(
            makeText({
              type: 'text',
              name: 'Monochrome Right Subheadline',
              role: 'supporting',
              text: supporting,
              x: rightX,
              y: sY,
              width: rightW,
              height: sFit.height,
              fontFamily: bodyFont,
              fontSize: sFit.fontSize,
              fontWeight: 700,
              textAlign: 'right',
              color: textMain,
              zIndex: 12,
            })
          );
          bodyY = sY + sFit.height + Math.round(18 * scale);
        }
        els.push(
          makeText({
            type: 'paragraph',
            name: 'Monochrome Right Body',
            role: 'body',
            text: bodyText,
            x: bodyX,
            y: Math.min(bodyY, bottomSafeY - bodyFit.height),
            width: bodyW,
            height: bodyFit.height,
            fontFamily: bodyFont,
            fontSize: bodyFit.fontSize,
            textAlign: 'right',
            lineHeight: 1.44,
            color: textSub,
            zIndex: 12,
          })
        );
        return els;
      }

      if (useCenterPose) {
        const cHeadW = Math.round(contentW * 0.86);
        const cBodyW = Math.round(contentW * 0.74);
        const headFit = fitTextBlock(headline, cHeadW, Math.round(height * 0.24), Math.round(56 * scale), Math.round(36 * scale), 1.08, 0, true);
        const sFit = supporting
          ? fitTextBlock(supporting, cBodyW, Math.round(height * 0.12), Math.round(23 * scale), Math.round(18 * scale), 1.35)
          : null;
        const sBlockH = sFit ? Math.round(14 * scale) + sFit.height : 0;
        const bodyMaxH = Math.max(Math.round(90 * scale), bottomSafeY - topSafeY - headFit.height - sBlockH - Math.round(48 * scale));
        const bodyFit = fitTextBlock(bodyText, cBodyW, bodyMaxH, Math.round(27 * scale), Math.round(20 * scale), 1.44);
        const totalH = headFit.height + sBlockH + Math.round(20 * scale) + bodyFit.height;
        const startY = topSafeY + Math.max(Math.round(20 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

        const els: SlideElement[] = [
          ...chromeEls,
          makeText({
            type: 'heading',
            name: 'Monochrome Center Headline',
            role: 'headline',
            text: headline,
            x: Math.round((width - cHeadW) / 2),
            y: startY,
            width: cHeadW,
            height: headFit.height,
            fontFamily: headingFont,
            fontSize: headFit.fontSize,
            fontWeight: 800,
            textTransform: 'uppercase',
            textAlign: 'center',
            lineHeight: 1.08,
            color: textMain,
            zIndex: 12,
          }),
        ];
        let bodyY = startY + headFit.height + Math.round(20 * scale);
        if (sFit) {
          const sY = startY + headFit.height + Math.round(14 * scale);
          els.push(
            makeText({
              type: 'text',
              name: 'Monochrome Center Subheadline',
              role: 'supporting',
              text: supporting,
              x: Math.round((width - cBodyW) / 2),
              y: sY,
              width: cBodyW,
              height: sFit.height,
              fontFamily: bodyFont,
              fontSize: sFit.fontSize,
              fontWeight: 700,
              textAlign: 'center',
              color: textMain,
              zIndex: 12,
            })
          );
          bodyY = sY + sFit.height + Math.round(18 * scale);
        }
        els.push(
          makeText({
            type: 'paragraph',
            name: 'Monochrome Center Body',
            role: 'body',
            text: bodyText,
            x: Math.round((width - cBodyW) / 2),
            y: Math.min(bodyY, bottomSafeY - bodyFit.height),
            width: cBodyW,
            height: bodyFit.height,
            fontFamily: bodyFont,
            fontSize: bodyFit.fontSize,
            textAlign: 'center',
            lineHeight: 1.44,
            color: textSub,
            zIndex: 12,
          })
        );
        return els;
      }

      // Left-aligned dense essay (Slide 05) or airy left column (Slides 02 & 03)
      const headW = useWideDensePose ? contentW : Math.round(contentW * 0.78);
      const copyW = useWideDensePose ? Math.round(contentW * 0.94) : Math.round(contentW * 0.72);
      const headY = topSafeY + Math.round(useWideDensePose ? 24 * scale : 48 * scale);
      const headFit = fitTextBlock(
        headline,
        headW,
        Math.round(height * 0.2),
        Math.round(useWideDensePose ? 40 * scale : 56 * scale),
        Math.round(32 * scale),
        1.08,
        0,
        true
      );
      const sFit = supporting
        ? fitTextBlock(supporting, copyW, Math.round(height * 0.12), Math.round(24 * scale), Math.round(18 * scale), 1.35)
        : null;
      const subH = sFit ? Math.round(14 * scale) + sFit.height : 0;
      const bodyY = headY + headFit.height + subH + Math.round(20 * scale);
      const bodyFit = fitTextBlock(
        bodyText,
        copyW,
        Math.max(Math.round(90 * scale), bottomSafeY - bodyY - Math.round(12 * scale)),
        Math.round(28 * scale),
        Math.round(20 * scale),
        1.46
      );

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Monochrome Left Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: headY,
          width: headW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          textTransform: 'uppercase',
          lineHeight: 1.08,
          color: textMain,
          zIndex: 12,
        }),
      ];

      if (sFit) {
        els.push(
          makeText({
            type: 'text',
            name: 'Monochrome Left Subheadline',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: headY + headFit.height + Math.round(14 * scale),
            width: copyW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 700,
            color: textMain,
            zIndex: 12,
          })
        );
      }

      els.push(
        makeText({
          type: 'paragraph',
          name: 'Monochrome Left Body',
          role: 'body',
          text: bodyText,
          x: padX,
          y: bodyY,
          width: copyW,
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          lineHeight: 1.46,
          color: textSub,
          zIndex: 12,
        })
      );

      return els;
    }
  }
}

// ============================================================================
// BUILDER 2 — REFERENCE 2: OBSIDIAN SWISS (GENT HURUGLICA PITCH-BLACK GRID)
// ============================================================================
function buildObsidianSwissSlide(meta: ResolvedSlideMeta): SlideElement[] {
  const {
    layout,
    width,
    height,
    scale,
    padX,
    contentW,
    bg,
    textMain,
    textSub,
    accent,
    readableAccent,
    headingFont,
    bodyFont,
    slideIndex,
    totalSlides,
    headline,
    body,
    supporting,
    author,
    projectTitle,
    existingImage,
  } = meta;

  if (layout === 'full-image' && existingImage) {
    return renderFullBleedManualPhotoSlide(meta);
  }

  const dark = isDarkColor(bg);
  const slideTwoDigit = String(slideIndex + 1).padStart(2, '0');
  const totalTwoDigit = String(Math.max(totalSlides, 1)).padStart(2, '0');
  const footerY = height - Math.round(84 * scale);
  const topLogo = buildSyncedTopLogoElement(meta);
  const topSafeY = Math.max(Math.round(78 * scale), topLogo.reservedTopY);
  const bottomSafeY = height - Math.round(110 * scale);

  const isCenterFooter = (meta.deckBranding?.footerAlign || 'left') === 'center';
  const counterW = isCenterFooter ? Math.round(contentW * 0.24) : Math.round(contentW * 0.42);
  const counterText = `${projectTitle}\n${slideTwoDigit} / ${totalTwoDigit}`;
  const counterFit = fitTextBlock(
    counterText,
    counterW,
    Math.round(58 * scale),
    Math.round(isCenterFooter ? 14 * scale : 16 * scale),
    Math.round(13 * scale),
    1.28
  );
  const footer = buildSyncedFooterBrandingElements({
    meta,
    defaultText: `Brought to you by\n@${author.handle}`,
    footerY,
    textColor: textSub,
    fontSize: Math.round(16 * scale),
    fontWeight: 500,
    lineHeight: 1.3,
    secondaryWidth: counterW,
    maxWidthLeftRight: 0.48,
  });

  const chromeEls: SlideElement[] = [];
  if (topLogo.element) {
    chromeEls.push(topLogo.element);
  }
  chromeEls.push(
    ...footer.elements,
    makeText({
      type: 'text',
      name: 'Swiss Deck Counter',
      role: 'badge',
      text: counterText,
      x: footer.secondaryX,
      y: footerY,
      width: counterW,
      height: counterFit.height,
      fontFamily: bodyFont,
      fontSize: counterFit.fontSize,
      fontWeight: 600,
      lineHeight: 1.28,
      textAlign: footer.secondaryTextAlign,
      color: textSub,
      zIndex: 25,
    })
  );

  if (layout === 'image-text' && existingImage) {
    return renderManualPhotoSplitSlide(meta, chromeEls, topSafeY, bottomSafeY);
  }

  const pushSwissHollowHeader = (numText: string, yStart: number): { els: SlideElement[]; nextY: number } => {
    const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.16), Math.round(52 * scale), Math.round(32 * scale), 1.04, 0, true);
    const numH = Math.round(82 * scale);
    const headY = yStart + numH + Math.round(10 * scale);
    const ruleY = headY + headFit.height + Math.round(16 * scale);
    return {
      els: [
        makeText({
          type: 'heading',
          name: 'Swiss Hollow Index',
          role: 'badge',
          text: numText,
          x: padX,
          y: yStart,
          width: Math.round(180 * scale),
          height: numH,
          fontFamily: headingFont,
          fontSize: Math.round(74 * scale),
          fontWeight: 800,
          lineHeight: 1.0,
          color: 'transparent',
          strokeColor: textMain,
          strokeWidth: 1.8,
          zIndex: 12,
        }),
        makeText({
          type: 'heading',
          name: 'Swiss Section Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: headY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          textTransform: 'uppercase',
          lineHeight: 1.04,
          color: textMain,
          zIndex: 12,
        }),
        makeShape({
          type: 'divider',
          name: 'Swiss Hairline Rule',
          x: padX,
          y: ruleY,
          width: contentW,
          height: 1,
          fill: textMain,
          opacity: 0.22,
          zIndex: 6,
        }),
      ],
      nextY: ruleY + Math.round(24 * scale),
    };
  };

  switch (layout) {
    case 'editorial-cover': {
      // Ref 2 Row 1 Col 1: Massive stacked uppercase left title in vast black negative space
      const titleW = Math.round(contentW * 0.9);
      const headlineFit = fitTextBlock(headline, titleW, Math.round(height * 0.42), Math.round(88 * scale), Math.round(44 * scale), 0.98, 0, true);
      const leadCopy = body || supporting || 'Clear minimalist framing engineered to command attention on slide one.';
      const showExtraSupport = Boolean(body && supporting);
      const sFit = showExtraSupport
        ? fitTextBlock(supporting, Math.round(contentW * 0.84), Math.round(height * 0.12), Math.round(24 * scale), Math.round(18 * scale), 1.35)
        : null;
      const bodyFit = fitTextBlock(leadCopy, Math.round(contentW * 0.8), Math.round(height * 0.2), Math.round(26 * scale), Math.round(19 * scale), 1.4);
      const totalH = headlineFit.height + Math.round(34 * scale) + (sFit ? sFit.height + Math.round(14 * scale) : 0) + bodyFit.height;
      const startY = topSafeY + Math.max(Math.round(32 * scale), Math.round((bottomSafeY - topSafeY - totalH) * 0.48));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Swiss Cover Title',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY,
          width: titleW,
          height: headlineFit.height,
          fontFamily: headingFont,
          fontSize: headlineFit.fontSize,
          fontWeight: 800,
          textTransform: 'uppercase',
          lineHeight: 0.98,
          color: textMain,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Swiss Violet Marker',
          x: padX,
          y: startY + headlineFit.height + Math.round(14 * scale),
          width: Math.round(72 * scale),
          height: Math.round(5 * scale),
          fill: readableAccent,
          borderRadius: 1,
          zIndex: 10,
        }),
      ];

      let leadY = startY + headlineFit.height + Math.round(34 * scale);
      if (sFit) {
        els.push(
          makeText({
            type: 'text',
            name: 'Swiss Cover Subheadline',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: leadY,
            width: Math.round(contentW * 0.84),
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 600,
            color: readableAccent,
            zIndex: 12,
          })
        );
        leadY += sFit.height + Math.round(14 * scale);
      }

      els.push(
        makeText({
          type: body ? 'paragraph' : 'text',
          name: 'Swiss Cover Lead',
          role: body ? 'body' : 'supporting',
          text: leadCopy,
          x: padX,
          y: Math.min(leadY, bottomSafeY - bodyFit.height),
          width: Math.round(contentW * 0.8),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          lineHeight: 1.4,
          color: textSub,
          zIndex: 12,
        })
      );
      return els;
    }

    case 'image-text': {
      // Ref 2 Row 1 Cols 2–3 / Row 2 Col 1: Calm floating mid-canvas subheading + compact paragraph in pitch black
      const blockW = Math.round(contentW * 0.82);
      const headFit = fitTextBlock(headline, blockW, Math.round(height * 0.16), Math.round(38 * scale), Math.round(26 * scale), 1.15);
      const copy = body || 'Minimal negative space slows the eye down and boosts comprehension.';
      const bodyFit = fitTextBlock(copy, blockW, Math.round(height * 0.28), Math.round(27 * scale), Math.round(20 * scale), 1.44);
      const supportReserve = supporting ? Math.round(64 * scale) : 0;
      const totalH = headFit.height + Math.round(16 * scale) + bodyFit.height + supportReserve;
      const startY = topSafeY + Math.max(Math.round(32 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Swiss Floating Sub-Head',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY,
          width: blockW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 700,
          lineHeight: 1.15,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Swiss Floating Copy',
          role: 'body',
          text: copy,
          x: padX,
          y: startY + headFit.height + Math.round(16 * scale),
          width: blockW,
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          lineHeight: 1.44,
          color: textSub,
          zIndex: 12,
        }),
      ];
      if (supporting) {
        const sY = startY + headFit.height + Math.round(16 * scale) + bodyFit.height + Math.round(20 * scale);
        const sFit = fitTextBlock(supporting, blockW, Math.max(Math.round(40 * scale), bottomSafeY - sY), Math.round(21 * scale), Math.round(18 * scale), 1.35);
        els.push(
          makeText({
            type: 'text',
            name: 'Swiss Floating Note',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: Math.min(sY, bottomSafeY - sFit.height),
            width: blockW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 600,
            color: readableAccent,
            zIndex: 12,
          })
        );
      }
      return els;
    }

    case 'big-typography':
    case 'full-image':
    case 'quote': {
      // Ref 2 Row 2 Col 2 ("SUBTITLE TEXT HERE"): Left-aligned bold uppercase statement + crisp white underline & violet tip
      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.34), Math.round(72 * scale), Math.round(38 * scale), 1.02, 0, true);
      const copy = body || '';
      const bodyFit = copy
        ? fitTextBlock(copy, Math.round(contentW * 0.85), Math.round(height * 0.22), Math.round(27 * scale), Math.round(20 * scale), 1.42)
        : { fontSize: Math.round(26 * scale), height: 0 };
      const supportReserve = supporting ? Math.round(64 * scale) : 0;
      const totalH = headFit.height + Math.round(28 * scale) + bodyFit.height + supportReserve;
      const startY = topSafeY + Math.max(Math.round(24 * scale), Math.round((bottomSafeY - topSafeY - totalH) * 0.56));
      const ruleY = startY + headFit.height + Math.round(14 * scale);

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Swiss Statement Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          textTransform: 'uppercase',
          lineHeight: 1.02,
          color: textMain,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Swiss Statement Underline',
          x: padX,
          y: ruleY,
          width: Math.round(contentW * 0.88),
          height: 2,
          fill: textMain,
          opacity: 0.92,
          zIndex: 8,
        }),
        makeShape({
          type: 'rect',
          name: 'Swiss Violet Endpoint',
          x: padX + Math.round(contentW * 0.88) + Math.round(10 * scale),
          y: ruleY - Math.round(3 * scale),
          width: Math.round(8 * scale),
          height: Math.round(8 * scale),
          fill: readableAccent,
          borderRadius: 1,
          zIndex: 10,
        }),
      ];

      let cursorY = ruleY + Math.round(26 * scale);
      if (copy) {
        els.push(
          makeText({
            type: 'paragraph',
            name: 'Swiss Statement Body',
            role: 'body',
            text: copy,
            x: padX,
            y: cursorY,
            width: Math.round(contentW * 0.85),
            height: bodyFit.height,
            fontFamily: bodyFont,
            fontSize: bodyFit.fontSize,
            lineHeight: 1.42,
            color: textSub,
            zIndex: 12,
          })
        );
        cursorY += bodyFit.height + Math.round(18 * scale);
      }

      if (supporting) {
        const sFit = fitTextBlock(supporting, contentW, Math.max(Math.round(40 * scale), bottomSafeY - cursorY), Math.round(21 * scale), Math.round(18 * scale), 1.35);
        els.push(
          makeText({
            type: 'text',
            name: 'Swiss Statement Note',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: Math.min(cursorY, bottomSafeY - sFit.height),
            width: contentW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 600,
            color: readableAccent,
            zIndex: 12,
          })
        );
      }
      return els;
    }

    case 'comparison': {
      // Ref 2 Row 3 Col 1: Hollow numeral -> Sub-head -> Pros: / Cons: stacked vertical layout
      const [proCopy, conCopy] = splitComparisonParts(body);
      const header = pushSwissHollowHeader(slideTwoDigit, topSafeY + Math.round(16 * scale));
      const supportReserve = supporting ? Math.round(68 * scale) : 0;
      const bodySpace = Math.max(Math.round(260 * scale), bottomSafeY - supportReserve - header.nextY - Math.round(16 * scale));
      const halfMax = Math.max(Math.round(90 * scale), Math.floor((bodySpace - Math.round(112 * scale)) / 2));

      const proFit = fitTextBlock(`- ${proCopy}`, contentW - Math.round(16 * scale), halfMax, Math.round(25 * scale), Math.round(19 * scale), 1.4);
      const conFit = fitTextBlock(`- ${conCopy}`, contentW - Math.round(16 * scale), halfMax, Math.round(25 * scale), Math.round(19 * scale), 1.4);

      const proLabelY = header.nextY;
      const proBodyY = proLabelY + Math.round(38 * scale);
      const conLabelY = proBodyY + proFit.height + Math.round(28 * scale);
      const conBodyY = conLabelY + Math.round(38 * scale);

      const els: SlideElement[] = [
        ...chromeEls,
        ...header.els,
        makeText({
          type: 'text',
          name: 'Swiss Pros Label',
          role: 'kicker',
          text: 'Pros:',
          x: padX,
          y: proLabelY,
          width: Math.round(180 * scale),
          height: Math.round(32 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(21 * scale),
          fontWeight: 700,
          underline: true,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Left Comparison Copy',
          role: 'body',
          text: `- ${proCopy}`,
          x: padX + Math.round(12 * scale),
          y: proBodyY,
          width: contentW - Math.round(12 * scale),
          height: proFit.height,
          fontFamily: bodyFont,
          fontSize: proFit.fontSize,
          lineHeight: 1.4,
          color: textSub,
          zIndex: 12,
        }),
        makeText({
          type: 'text',
          name: 'Swiss Cons Label',
          role: 'kicker',
          text: 'Cons:',
          x: padX,
          y: conLabelY,
          width: Math.round(180 * scale),
          height: Math.round(32 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(21 * scale),
          fontWeight: 700,
          underline: true,
          color: readableAccent,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Right Comparison Copy',
          role: 'body',
          text: `- ${conCopy}`,
          x: padX + Math.round(12 * scale),
          y: conBodyY,
          width: contentW - Math.round(12 * scale),
          height: conFit.height,
          fontFamily: bodyFont,
          fontSize: conFit.fontSize,
          lineHeight: 1.4,
          color: textMain,
          zIndex: 12,
        }),
      ];

      if (supporting) {
        const sY = Math.min(conBodyY + conFit.height + Math.round(22 * scale), bottomSafeY - Math.round(48 * scale));
        const sFit = fitTextBlock(supporting, contentW, Math.max(Math.round(40 * scale), bottomSafeY - sY), Math.round(21 * scale), Math.round(18 * scale), 1.35);
        els.push(
          makeText({
            type: 'text',
            name: 'Swiss Comparison Takeaway',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: Math.min(sY, bottomSafeY - sFit.height),
            width: contentW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 600,
            color: readableAccent,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'statistics': {
      // Ref 2 Row 3 Col 2: Hollow index + Sub-head + Side-by-Side Two-Tone Violet/White Data Bars & Side Note
      const header = pushSwissHollowHeader(slideTwoDigit, topSafeY + Math.round(16 * scale));
      const statMatch = headline.match(/([\d.,]+%|\d+[xX+]?)/);
      const statNumber = statMatch ? statMatch[1] : '';

      const barsW = Math.round(contentW * 0.56);
      const noteX = padX + barsW + Math.round(28 * scale);
      const noteW = contentW - barsW - Math.round(28 * scale);
      const barY = header.nextY + Math.round(24 * scale);
      const barH = Math.round(44 * scale);
      const barGap = Math.round(14 * scale);

      const explain = body || 'Comparing effort against clarity makes visual priorities unmistakable.';
      const noteMaxH = Math.max(Math.round(140 * scale), bottomSafeY - barY - Math.round(20 * scale));
      const noteFit = fitTextBlock(explain, noteW, noteMaxH, Math.round(23 * scale), Math.round(19 * scale), 1.4);

      const els: SlideElement[] = [...chromeEls, ...header.els];
      if (statNumber) {
        els.push(
          makeText({
            type: 'text',
            name: 'Swiss Stat Highlight',
            role: 'badge',
            text: statNumber,
            x: noteX,
            y: barY - Math.round(6 * scale),
            width: noteW,
            height: Math.round(46 * scale),
            fontFamily: headingFont,
            fontSize: Math.round(38 * scale),
            fontWeight: 800,
            color: readableAccent,
            zIndex: 12,
          })
        );
      }

      const ratios = [0.68, 0.88, 0.96];
      const violetShares = [0.46, 0.36, 0.62];
      ratios.forEach((totalFrac, idx) => {
        const yPos = barY + idx * (barH + barGap);
        const totalW = Math.round(barsW * totalFrac);
        const violetW = Math.round(barsW * violetShares[idx]);
        els.push(
          makeShape({
            type: 'rect',
            name: `Swiss White Bar ${idx + 1}`,
            x: padX,
            y: yPos,
            width: totalW,
            height: barH,
            fill: dark ? '#FFFFFF' : '#E4E4E7',
            borderRadius: 2,
            zIndex: 5,
          }),
          makeShape({
            type: 'rect',
            name: `Swiss Violet Bar ${idx + 1}`,
            x: padX,
            y: yPos,
            width: violetW,
            height: barH,
            fill: accent,
            borderRadius: 2,
            zIndex: 8,
          })
        );
      });

      const noteTopY = statNumber ? barY + Math.round(48 * scale) : barY;
      els.push(
        makeText({
          type: 'paragraph',
          name: 'Swiss Stat Commentary',
          role: 'body',
          text: explain,
          x: noteX,
          y: noteTopY,
          width: noteW,
          height: noteFit.height,
          fontFamily: bodyFont,
          fontSize: noteFit.fontSize,
          lineHeight: 1.4,
          color: textSub,
          zIndex: 12,
        })
      );

      if (supporting) {
        const sY = Math.max(barY + barH * 3 + barGap * 2 + Math.round(28 * scale), noteTopY + noteFit.height + Math.round(20 * scale));
        if (sY < bottomSafeY - Math.round(36 * scale)) {
          const sFit = fitTextBlock(supporting, contentW, bottomSafeY - sY, Math.round(21 * scale), Math.round(18 * scale), 1.35);
          els.push(
            makeText({
              type: 'text',
              name: 'Swiss Stat Supporting',
              role: 'supporting',
              text: supporting,
              x: padX,
              y: Math.min(sY, bottomSafeY - sFit.height),
              width: contentW,
              height: sFit.height,
              fontFamily: bodyFont,
              fontSize: sFit.fontSize,
              fontWeight: 600,
              color: readableAccent,
              zIndex: 12,
            })
          );
        }
      }

      return els;
    }

    case 'numbered-list': {
      // Strictly aligned step nodes along padX (zero diagonal stair-step drift) + proportional row spacing
      const header = pushSwissHollowHeader(slideTwoDigit, topSafeY + Math.round(16 * scale));
      const points = extractListPoints(body);
      const badgeSize = Math.round(44 * scale);
      const textX = padX + badgeSize + Math.round(20 * scale);
      const itemW = Math.max(Math.round(260 * scale), width - padX - textX);
      const supportReserve = supporting ? Math.round(68 * scale) : 0;
      const availH = Math.max(Math.round(220 * scale), bottomSafeY - supportReserve - header.nextY - Math.round(12 * scale));
      const maxPerRow = Math.max(Math.round(72 * scale), Math.floor(availH / points.length) - Math.round(16 * scale));

      const rowFits = points.map((pt) =>
        fitTextBlock(pt, itemW, maxPerRow, Math.round(24 * scale), Math.round(18 * scale), 1.38)
      );
      const rowGap = Math.round(18 * scale);
      const btnTextOnAccent = pickReadableTextColor(accent, '#111111', '#FFFFFF');

      const els: SlideElement[] = [...chromeEls, ...header.els];
      let rowY = header.nextY + Math.round(12 * scale);

      points.forEach((pt, idx) => {
        const itemFit = rowFits[idx];
        const rowH = Math.max(badgeSize, itemFit.height);

        els.push(
          makeShape({
            type: 'circle',
            name: `Swiss Step Node ${idx + 1}`,
            x: padX,
            y: rowY + Math.round(2 * scale),
            width: badgeSize,
            height: badgeSize,
            fill: accent,
            zIndex: 8,
          }),
          makeText({
            type: 'text',
            name: `Swiss Step Digit ${idx + 1}`,
            role: 'badge',
            text: String(idx + 1).padStart(2, '0'),
            x: padX,
            y: rowY + Math.round(10 * scale),
            width: badgeSize,
            height: Math.round(26 * scale),
            fontFamily: headingFont,
            fontSize: Math.round(18 * scale),
            fontWeight: 800,
            textAlign: 'center',
            color: btnTextOnAccent,
            zIndex: 12,
          }),
          makeText({
            type: 'paragraph',
            name: `List Item ${idx + 1}`,
            role: 'body',
            text: pt,
            x: textX,
            y: rowY + Math.max(0, Math.round((rowH - itemFit.height) / 2)),
            width: itemW,
            height: itemFit.height,
            fontFamily: bodyFont,
            fontSize: itemFit.fontSize,
            fontWeight: 500,
            lineHeight: 1.38,
            color: textSub,
            zIndex: 12,
          })
        );

        rowY += rowH + rowGap;
        if (idx < points.length - 1) {
          els.push(
            makeShape({
              type: 'line',
              name: `Swiss Step Divider ${idx + 1}`,
              x: textX,
              y: rowY - Math.round(rowGap / 2),
              width: itemW,
              height: 1,
              fill: dark ? '#27272F' : '#E2E8F0',
              zIndex: 6,
            })
          );
        }
      });

      if (supporting) {
        const sY = Math.min(rowY + Math.round(4 * scale), bottomSafeY - Math.round(52 * scale));
        const sFit = fitTextBlock(supporting, contentW, Math.max(Math.round(40 * scale), bottomSafeY - sY), Math.round(21 * scale), Math.round(18 * scale), 1.35);
        els.push(
          makeText({
            type: 'text',
            name: 'Swiss List Supporting',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: Math.min(sY, bottomSafeY - sFit.height),
            width: contentW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 600,
            color: readableAccent,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'cta-closing': {
      // Ref 2 Follow Card: Circle Monogram Badge (pure shape+text, zero image) -> hairline -> accent CTA pill -> bold prompt & handle
      const badgeSize = Math.round(132 * scale);
      const ctaLabel = supporting || 'Follow';
      const isLongCta = ctaLabel.length > 26;
      const btnFill = accent;
      const btnFg = pickReadableTextColor(btnFill, '#111111', '#FFFFFF');

      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.2), Math.round(44 * scale), Math.round(30 * scale), 1.1, 0, true);
      const bodyCopy = body || `Follow @${author.handle} for more structured insights & weekly playbooks.`;
      const bodyFit = fitTextBlock(bodyCopy, contentW, Math.round(height * 0.2), Math.round(26 * scale), Math.round(19 * scale), 1.42);

      const pillMaxW = isLongCta ? contentW : Math.min(contentW - badgeSize - Math.round(90 * scale), Math.max(Math.round(200 * scale), Math.round(ctaLabel.length * 15 * scale + 64 * scale)));
      const pillFit = fitTextBlock(ctaLabel, pillMaxW - Math.round(32 * scale), Math.round(height * 0.14), Math.round(22 * scale), Math.round(18 * scale), 1.3);
      const pillH = Math.max(Math.round(54 * scale), pillFit.height + Math.round(22 * scale));

      const topRowH = isLongCta ? badgeSize + Math.round(20 * scale) + pillH : badgeSize;
      const totalH = topRowH + Math.round(34 * scale) + headFit.height + Math.round(18 * scale) + bodyFit.height;
      const startY = topSafeY + Math.max(Math.round(28 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      const els: SlideElement[] = [
        ...chromeEls,
        makeShape({
          type: 'circle',
          name: 'Swiss Monogram Ring',
          x: padX,
          y: startY,
          width: badgeSize,
          height: badgeSize,
          fill: dark ? '#18181F' : '#F4F4F5',
          stroke: accent,
          strokeWidth: 3.5,
          zIndex: 8,
        }),
        makeText({
          type: 'heading',
          name: 'Swiss Monogram Initials',
          role: 'badge',
          text: author.initials,
          x: padX,
          y: startY + Math.round(36 * scale),
          width: badgeSize,
          height: Math.round(62 * scale),
          fontFamily: headingFont,
          fontSize: Math.round(46 * scale),
          fontWeight: 800,
          textAlign: 'center',
          color: textMain,
          zIndex: 12,
        }),
      ];

      if (isLongCta) {
        const pY = startY + badgeSize + Math.round(20 * scale);
        els.push(
          makeShape({
            type: 'rect',
            name: 'Swiss CTA Pill',
            x: padX,
            y: pY,
            width: pillMaxW,
            height: pillH,
            fill: btnFill,
            borderRadius: 10,
            zIndex: 8,
          }),
          makeText({
            type: 'text',
            name: 'Swiss CTA Label',
            role: 'supporting',
            text: ctaLabel,
            x: padX + Math.round(16 * scale),
            y: pY + Math.round((pillH - pillFit.height) / 2),
            width: pillMaxW - Math.round(32 * scale),
            height: pillFit.height,
            fontFamily: bodyFont,
            fontSize: pillFit.fontSize,
            fontWeight: 700,
            textAlign: 'center',
            lineHeight: 1.3,
            color: btnFg,
            zIndex: 12,
          })
        );
      } else {
        const lineX = padX + badgeSize + Math.round(24 * scale);
        const pillX = width - padX - pillMaxW;
        const lineW = Math.max(Math.round(48 * scale), pillX - lineX - Math.round(20 * scale));
        const pillY = startY + Math.round((badgeSize - pillH) / 2);
        els.push(
          makeShape({
            type: 'divider',
            name: 'Swiss Pointer Hairline',
            x: lineX,
            y: startY + Math.round(badgeSize / 2),
            width: lineW,
            height: 2,
            fill: textMain,
            opacity: 0.75,
            zIndex: 8,
          }),
          makeShape({
            type: 'rect',
            name: 'Swiss CTA Pill',
            x: pillX,
            y: pillY,
            width: pillMaxW,
            height: pillH,
            fill: btnFill,
            borderRadius: 8,
            zIndex: 8,
          }),
          makeText({
            type: 'text',
            name: 'Swiss CTA Label',
            role: 'supporting',
            text: ctaLabel,
            x: pillX + Math.round(16 * scale),
            y: pillY + Math.round((pillH - pillFit.height) / 2),
            width: pillMaxW - Math.round(32 * scale),
            height: pillFit.height,
            fontFamily: bodyFont,
            fontSize: pillFit.fontSize,
            fontWeight: 700,
            textAlign: 'center',
            lineHeight: 1.3,
            color: btnFg,
            zIndex: 12,
          })
        );
      }

      const textTopY = startY + topRowH + Math.round(34 * scale);
      els.push(
        makeText({
          type: 'heading',
          name: 'Swiss CTA Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: textTopY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          textTransform: 'uppercase',
          lineHeight: 1.1,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Swiss CTA Body',
          role: 'body',
          text: bodyCopy,
          x: padX,
          y: textTopY + headFit.height + Math.round(18 * scale),
          width: contentW,
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          lineHeight: 1.42,
          color: textSub,
          zIndex: 12,
        })
      );

      return els;
    }

    case 'editorial-content':
    default: {
      // Ref 2 Row 2 Col 3 ("01 SUB-HEAD TEXT HERE"): Hollow numeral -> Headline -> Subheadline -> concise bullet points
      const header = pushSwissHollowHeader(slideTwoDigit, topSafeY + Math.round(24 * scale));
      const sFit = supporting
        ? fitTextBlock(supporting, contentW, Math.round(height * 0.12), Math.round(23 * scale), Math.round(18 * scale), 1.35)
        : null;
      const bodyStartY = header.nextY + (sFit ? sFit.height + Math.round(16 * scale) : 0);
      const bodyText = body || 'Break complex insight into two concise points aligned neatly under your hairline rule.';
      const sentences = bodyText.split(/\r?\n|(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
      const formatted = sentences.length >= 2
        ? sentences.slice(0, 3).map((s) => `- ${s}`).join('\n')
        : bodyText;

      const bodyFit = fitTextBlock(
        formatted,
        contentW,
        Math.max(Math.round(90 * scale), bottomSafeY - bodyStartY - Math.round(16 * scale)),
        Math.round(27 * scale),
        Math.round(20 * scale),
        1.48
      );

      const els: SlideElement[] = [
        ...chromeEls,
        ...header.els,
      ];

      if (sFit) {
        els.push(
          makeText({
            type: 'text',
            name: 'Swiss Subheadline',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: header.nextY,
            width: contentW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 600,
            color: readableAccent,
            zIndex: 12,
          })
        );
      }

      els.push(
        makeText({
          type: 'paragraph',
          name: 'Swiss Slide Copy',
          role: 'body',
          text: formatted,
          x: padX,
          y: bodyStartY,
          width: contentW,
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          lineHeight: 1.48,
          color: textSub,
          zIndex: 12,
        })
      );

      return els;
    }
  }
}

// ============================================================================
// BUILDER 3 — REFERENCE 3: AURA GRADIENT SERIF (EDITORIAL MAGAZINE)
// ============================================================================
function buildAuraGradientSlide(meta: ResolvedSlideMeta): SlideElement[] {
  const {
    layout,
    width,
    height,
    scale,
    padX,
    contentW,
    textMain,
    textSub,
    headingFont,
    bodyFont,
    slideIndex,
    headline,
    body,
    supporting,
    author,
    existingImage,
  } = meta;

  if (layout === 'full-image' && existingImage) {
    return renderFullBleedManualPhotoSlide(meta);
  }

  const slideTwoDigit = String(slideIndex + 1).padStart(2, '0');
  const footerY = height - Math.round(92 * scale);
  const topLogo = buildSyncedTopLogoElement(meta);
  const topSafeY = Math.max(Math.round(132 * scale), topLogo.reservedTopY);
  const bottomSafeY = height - Math.round(124 * scale);
  const useSupportAsAuraPill = Boolean(
    supporting && supporting.length <= 22 && !body && layout !== 'editorial-cover'
  );
  const shortPillLabel = useSupportAsAuraPill ? supporting : 'swipe to learn';
  const isCenterFooter = (meta.deckBranding?.footerAlign || 'left') === 'center';

  const chromeEls: SlideElement[] = [];
  if (topLogo.element) {
    chromeEls.push(topLogo.element);
  }
  if (topLogo.placement !== 'top-left') {
    chromeEls.push(
      makeText({
        type: 'text',
        name: 'Aura Corner Arrow',
        role: 'badge',
        text: '↘',
        x: padX,
        y: Math.round(52 * scale),
        width: Math.round(58 * scale),
        height: Math.round(56 * scale),
        fontFamily: bodyFont,
        fontSize: Math.round(44 * scale),
        fontWeight: 400,
        lineHeight: 1.0,
        color: textMain,
        zIndex: 25,
      })
    );
  }
  if (topLogo.placement !== 'top-right') {
    chromeEls.push(
      makeText({
        type: 'text',
        name: 'Aura Slide Index',
        role: 'badge',
        text: slideTwoDigit,
        x: width - padX - Math.round(110 * scale),
        y: Math.round(66 * scale),
        width: Math.round(110 * scale),
        height: Math.round(32 * scale),
        fontFamily: bodyFont,
        fontSize: Math.round(20 * scale),
        fontWeight: 500,
        textAlign: 'right',
        color: textMain,
        zIndex: 25,
      })
    );
  }

  const rawPillW = Math.max(
    Math.round(200 * scale),
    Math.round(shortPillLabel.length * 13.5 * scale + 56 * scale)
  );
  const pillW =
    layout === 'cta-closing'
      ? Math.round(90 * scale)
      : isCenterFooter
        ? Math.min(Math.round(contentW * 0.24), rawPillW)
        : Math.min(Math.round(contentW * 0.44), rawPillW);

  const footer = buildSyncedFooterBrandingElements({
    meta,
    defaultText: `@${author.handle}`,
    footerY: footerY + Math.round(6 * scale),
    textColor: textMain,
    fontSize: Math.round(19 * scale),
    fontWeight: 500,
    secondaryWidth: pillW,
    maxWidthLeftRight: 0.48,
  });
  chromeEls.push(...footer.elements);

  if (layout !== 'cta-closing') {
    const labelFit = fitTextBlock(
      shortPillLabel,
      pillW - Math.round(24 * scale),
      Math.round(38 * scale),
      Math.round(isCenterFooter ? 17 * scale : 19 * scale),
      Math.round(14 * scale),
      1.2
    );
    const pillH = Math.max(Math.round(48 * scale), labelFit.height + Math.round(18 * scale));
    chromeEls.push(
      makeShape({
        type: 'rect',
        name: 'Aura Stadium Pill',
        x: footer.secondaryX,
        y: footerY,
        width: pillW,
        height: pillH,
        fill: 'transparent',
        stroke: textMain,
        strokeWidth: 1.8,
        borderRadius: 999,
        zIndex: 18,
      }),
      makeText({
        type: 'text',
        name: 'Aura Stadium Label',
        role: 'badge',
        text: shortPillLabel,
        x: footer.secondaryX + Math.round(12 * scale),
        y: footerY + Math.round((pillH - labelFit.height) / 2),
        width: pillW - Math.round(24 * scale),
        height: labelFit.height,
        fontFamily: bodyFont,
        fontSize: labelFit.fontSize,
        fontWeight: 500,
        textAlign: 'center',
        lineHeight: 1.2,
        color: textMain,
        zIndex: 22,
      })
    );
  }

  if (layout === 'image-text' && existingImage) {
    return renderManualPhotoSplitSlide(meta, chromeEls, topSafeY, bottomSafeY);
  }

  switch (layout) {
    case 'editorial-cover': {
      // Ref 3 Cover: Large serene Playfair Display serif headline floating over generous airy gradient + understated subcopy
      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.42), Math.round(82 * scale), Math.round(44 * scale), 1.07);
      const leadCopy = body || supporting || 'Quiet editorial storytelling built with poise and clear hierarchy.';
      const bodyFit = fitTextBlock(leadCopy, Math.round(contentW * 0.86), Math.round(height * 0.2), Math.round(28 * scale), Math.round(21 * scale), 1.44);
      const extraNote = body && supporting && supporting.length > 22 ? supporting : '';
      const totalH = headFit.height + Math.round(28 * scale) + bodyFit.height + (extraNote ? Math.round(64 * scale) : 0);
      const startY = topSafeY + Math.max(Math.round(48 * scale), Math.round((bottomSafeY - topSafeY - totalH) * 0.45));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Aura Cover Title',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 500,
          lineHeight: 1.07,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: body ? 'paragraph' : 'text',
          name: 'Aura Cover Lead',
          role: body ? 'body' : 'supporting',
          text: leadCopy,
          x: padX,
          y: startY + headFit.height + Math.round(28 * scale),
          width: Math.round(contentW * 0.86),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          lineHeight: 1.44,
          color: textSub,
          zIndex: 12,
        }),
      ];

      if (extraNote) {
        const sY = startY + headFit.height + Math.round(28 * scale) + bodyFit.height + Math.round(20 * scale);
        const sFit = fitTextBlock(extraNote, contentW, Math.max(Math.round(40 * scale), bottomSafeY - sY), Math.round(22 * scale), Math.round(18 * scale), 1.38);
        els.push(
          makeText({
            type: 'text',
            name: 'Aura Cover Note',
            role: 'supporting',
            text: extraNote,
            x: padX,
            y: Math.min(sY, bottomSafeY - sFit.height),
            width: contentW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 600,
            color: textMain,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'image-text': {
      // Magazine 2-Column Spread (Left serif headline & vertical rule | Right editorial prose)
      const leftW = Math.round(contentW * 0.43);
      const dividerX = padX + leftW + Math.round(24 * scale);
      const rightX = dividerX + Math.round(24 * scale);
      const rightW = contentW - leftW - Math.round(48 * scale);

      const spreadY = topSafeY + Math.round(52 * scale);
      const maxColH = bottomSafeY - spreadY - Math.round(24 * scale);
      const headFit = fitTextBlock(headline, leftW, Math.round(maxColH * 0.65), Math.round(46 * scale), Math.round(30 * scale), 1.12);
      const bodyText = body || 'Contrast structured reflection in one calm dual-column editorial layout.';
      const bodyFit = fitTextBlock(bodyText, rightW, Math.round(maxColH * 0.82), Math.round(25 * scale), Math.round(19 * scale), 1.46);

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Aura Left Serif Title',
          role: 'headline',
          text: headline,
          x: padX,
          y: spreadY,
          width: leftW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 500,
          lineHeight: 1.12,
          color: textMain,
          zIndex: 12,
        }),
        makeShape({
          type: 'divider',
          name: 'Aura Column Hairline',
          x: dividerX,
          y: spreadY,
          width: 1.5,
          height: Math.min(maxColH, Math.max(headFit.height + Math.round(40 * scale), bodyFit.height + Math.round(40 * scale))),
          fill: textMain,
          opacity: 0.35,
          zIndex: 8,
        }),
        makeText({
          type: 'paragraph',
          name: 'Aura Right Body Copy',
          role: 'body',
          text: bodyText,
          x: rightX,
          y: spreadY,
          width: rightW,
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          lineHeight: 1.46,
          color: textSub,
          zIndex: 12,
        }),
      ];

      if (supporting && supporting.length > 22) {
        const sY = spreadY + headFit.height + Math.round(24 * scale);
        const sFit = fitTextBlock(supporting, leftW, Math.max(Math.round(42 * scale), bottomSafeY - sY), Math.round(21 * scale), Math.round(18 * scale), 1.38);
        els.push(
          makeText({
            type: 'text',
            name: 'Aura Left Footnote',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: Math.min(sY, bottomSafeY - sFit.height),
            width: leftW,
            height: sFit.height,
            fontFamily: headingFont,
            fontSize: sFit.fontSize,
            italic: true,
            color: textMain,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'big-typography':
    case 'full-image': {
      // Bottom-Anchored Editorial Serif Statement with serene negative space above
      const kickerLabel = `CHAPTER ${slideTwoDigit}`;
      const bodyText = body || '';
      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.42), Math.round(74 * scale), Math.round(42 * scale), 1.07);
      const bodyFit = bodyText
        ? fitTextBlock(bodyText, Math.round(contentW * 0.86), Math.round(height * 0.2), Math.round(26 * scale), Math.round(20 * scale), 1.44)
        : { fontSize: Math.round(24 * scale), height: 0 };

      const supportReserve = supporting && supporting.length > 22 ? Math.round(62 * scale) : 0;
      const anchorBottom = bottomSafeY - Math.round(24 * scale);
      const totalBlockH = Math.round(42 * scale) + headFit.height + (bodyText ? Math.round(26 * scale) + bodyFit.height : 0) + supportReserve;
      const startY = Math.max(topSafeY + Math.round(24 * scale), anchorBottom - totalBlockH);

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'text',
          name: 'Aura Statement Kicker',
          role: 'badge',
          text: kickerLabel,
          x: padX,
          y: startY,
          width: Math.round(contentW * 0.5),
          height: Math.round(30 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(19 * scale),
          fontWeight: 500,
          letterSpacing: 100,
          color: textSub,
          zIndex: 12,
        }),
        makeText({
          type: 'heading',
          name: 'Aura Anchored Serif Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY + Math.round(42 * scale),
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 500,
          lineHeight: 1.07,
          color: textMain,
          zIndex: 12,
        }),
      ];

      let cursorY = startY + Math.round(42 * scale) + headFit.height + Math.round(24 * scale);
      if (bodyText) {
        els.push(
          makeText({
            type: 'paragraph',
            name: 'Aura Statement Subcopy',
            role: 'body',
            text: bodyText,
            x: padX,
            y: cursorY,
            width: Math.round(contentW * 0.86),
            height: bodyFit.height,
            fontFamily: bodyFont,
            fontSize: bodyFit.fontSize,
            lineHeight: 1.44,
            color: textSub,
            zIndex: 12,
          })
        );
        cursorY += bodyFit.height + Math.round(18 * scale);
      }

      if (supporting && supporting.length > 22) {
        const sFit = fitTextBlock(supporting, contentW, Math.max(Math.round(40 * scale), bottomSafeY - cursorY), Math.round(21 * scale), Math.round(18 * scale), 1.38);
        els.push(
          makeText({
            type: 'text',
            name: 'Aura Statement Note',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: Math.min(cursorY, bottomSafeY - sFit.height),
            width: contentW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 600,
            color: textMain,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'quote': {
      // Centered serene italic Playfair Display pull-quote with giant “ serif glyph & hairlines
      const qW = contentW - Math.round(56 * scale);
      const qX = padX + Math.round(28 * scale);
      const quoteFit = fitTextBlock(headline, qW, Math.round(height * 0.34), Math.round(56 * scale), Math.round(34 * scale), 1.18);
      const subCopy = body || 'Quiet perspective.';
      const subFit = fitTextBlock(subCopy, qW, Math.round(height * 0.2), Math.round(26 * scale), Math.round(20 * scale), 1.44);
      const hasExtra = Boolean(supporting && supporting.length > 22);
      const extraFit = hasExtra
        ? fitTextBlock(supporting, qW, Math.round(68 * scale), Math.round(21 * scale), Math.round(18 * scale), 1.36)
        : { fontSize: Math.round(21 * scale), height: 0 };

      const glyphH = Math.round(56 * scale);
      const totalH = glyphH + Math.round(16 * scale) + quoteFit.height + Math.round(28 * scale) + subFit.height + (hasExtra ? Math.round(18 * scale) + extraFit.height : 0);
      const startY = topSafeY + Math.max(Math.round(20 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Aura Quote Mark',
          role: 'badge',
          text: '“',
          x: padX,
          y: startY,
          width: contentW,
          height: glyphH,
          fontFamily: headingFont,
          fontSize: Math.round(68 * scale),
          fontWeight: 500,
          textAlign: 'center',
          lineHeight: 0.9,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'heading',
          name: 'Aura Quote Headline',
          role: 'headline',
          text: headline,
          x: qX,
          y: startY + glyphH + Math.round(12 * scale),
          width: qW,
          height: quoteFit.height,
          fontFamily: headingFont,
          fontSize: quoteFit.fontSize,
          fontWeight: 500,
          italic: true,
          textAlign: 'center',
          lineHeight: 1.18,
          color: textMain,
          zIndex: 12,
        }),
        makeShape({
          type: 'divider',
          name: 'Aura Quote Hairline',
          x: Math.round((width - 72 * scale) / 2),
          y: startY + glyphH + Math.round(12 * scale) + quoteFit.height + Math.round(14 * scale),
          width: Math.round(72 * scale),
          height: 1.5,
          fill: textMain,
          opacity: 0.35,
          zIndex: 8,
        }),
        makeText({
          type: 'paragraph',
          name: 'Aura Quote Subcopy',
          role: 'body',
          text: subCopy,
          x: qX,
          y: startY + glyphH + Math.round(32 * scale) + quoteFit.height,
          width: qW,
          height: subFit.height,
          fontFamily: bodyFont,
          fontSize: subFit.fontSize,
          textAlign: 'center',
          lineHeight: 1.44,
          color: textSub,
          zIndex: 12,
        }),
      ];

      if (hasExtra) {
        const sY = startY + glyphH + Math.round(32 * scale) + quoteFit.height + subFit.height + Math.round(18 * scale);
        els.push(
          makeText({
            type: 'text',
            name: 'Aura Quote Footnote',
            role: 'supporting',
            text: supporting,
            x: qX,
            y: Math.min(sY, bottomSafeY - extraFit.height),
            width: qW,
            height: extraFit.height,
            fontFamily: bodyFont,
            fontSize: extraFit.fontSize,
            fontWeight: 600,
            textAlign: 'center',
            color: textMain,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'numbered-list': {
      // 2x2 Outlined Editorial Grid Cards over bright pastel aura gradient
      const points = extractListPoints(body);
      const headY = topSafeY + Math.round(8 * scale);
      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.16), Math.round(48 * scale), Math.round(34 * scale), 1.12);
      const supportReserve = supporting && supporting.length > 22 ? Math.round(64 * scale) : 0;
      const gridTopY = headY + headFit.height + Math.round(28 * scale);
      const gridMaxH = Math.max(Math.round(320 * scale), bottomSafeY - supportReserve - gridTopY - Math.round(16 * scale));

      const useTwoCols = points.length >= 3;
      const cols = useTwoCols ? 2 : 1;
      const rows = Math.ceil(points.length / cols);
      const gapX = Math.round(22 * scale);
      const gapY = Math.round(22 * scale);
      const cellW = cols === 2 ? Math.round((contentW - gapX) / 2) : contentW;
      const cellH = Math.max(Math.round(148 * scale), Math.floor((gridMaxH - gapY * (rows - 1)) / rows));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Aura Grid Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: headY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 500,
          lineHeight: 1.12,
          color: textMain,
          zIndex: 12,
        }),
      ];

      points.forEach((pt, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = padX + col * (cellW + gapX);
        const cy = gridTopY + row * (cellH + gapY);
        const innerPad = Math.round(22 * scale);
        const innerW = cellW - innerPad * 2;
        const itemFit = fitTextBlock(pt, innerW, cellH - Math.round(84 * scale), Math.round(24 * scale), Math.round(18 * scale), 1.38);

        els.push(
          makeShape({
            type: 'rect',
            name: `Aura Grid Card ${idx + 1}`,
            x: cx,
            y: cy,
            width: cellW,
            height: cellH,
            fill: 'transparent',
            stroke: textMain,
            strokeWidth: 1.5,
            borderRadius: 22,
            zIndex: 6,
          }),
          makeText({
            type: 'text',
            name: `Aura Grid Num ${idx + 1}`,
            role: 'badge',
            text: String(idx + 1).padStart(2, '0'),
            x: cx + innerPad,
            y: cy + Math.round(18 * scale),
            width: innerW,
            height: Math.round(36 * scale),
            fontFamily: headingFont,
            fontSize: Math.round(28 * scale),
            italic: true,
            fontWeight: 500,
            color: textMain,
            zIndex: 12,
          }),
          makeText({
            type: 'paragraph',
            name: `List Item ${idx + 1}`,
            role: 'body',
            text: pt,
            x: cx + innerPad,
            y: cy + Math.round(62 * scale),
            width: innerW,
            height: itemFit.height,
            fontFamily: bodyFont,
            fontSize: itemFit.fontSize,
            fontWeight: 500,
            lineHeight: 1.38,
            color: textMain,
            zIndex: 12,
          })
        );
      });

      if (supporting && supporting.length > 22) {
        const sY = Math.min(gridTopY + rows * (cellH + gapY), bottomSafeY - Math.round(52 * scale));
        const sFit = fitTextBlock(supporting, contentW, Math.max(Math.round(40 * scale), bottomSafeY - sY), Math.round(21 * scale), Math.round(18 * scale), 1.35);
        els.push(
          makeText({
            type: 'text',
            name: 'Aura List Note',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: Math.min(sY, bottomSafeY - sFit.height),
            width: contentW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 600,
            color: textMain,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'comparison': {
      // Horizontal Top-vs-Bottom Magazine Contrast Split divided by delicate full hairline
      const [firstText, secondText] = splitComparisonParts(body);
      const headY = topSafeY + Math.round(8 * scale);
      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.16), Math.round(48 * scale), Math.round(32 * scale), 1.12);
      const supportReserve = supporting && supporting.length > 22 ? Math.round(66 * scale) : 0;
      const bodyAreaY = headY + headFit.height + Math.round(28 * scale);
      const halfH = Math.max(Math.round(140 * scale), Math.floor((bottomSafeY - supportReserve - bodyAreaY - Math.round(48 * scale)) / 2));

      const leftLabelW = Math.round(170 * scale);
      const copyX = padX + leftLabelW + Math.round(16 * scale);
      const copyW = contentW - leftLabelW - Math.round(16 * scale);

      const firstFit = fitTextBlock(firstText, copyW, halfH - Math.round(12 * scale), Math.round(26 * scale), Math.round(19 * scale), 1.42);
      const secondFit = fitTextBlock(secondText, copyW, halfH - Math.round(12 * scale), Math.round(26 * scale), Math.round(19 * scale), 1.42);
      const ruleY = bodyAreaY + halfH + Math.round(16 * scale);
      const lowerY = ruleY + Math.round(26 * scale);

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Aura Comparison Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: headY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 500,
          lineHeight: 1.12,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'text',
          name: 'Aura Compare Label A',
          role: 'kicker',
          text: 'Before',
          x: padX,
          y: bodyAreaY,
          width: leftLabelW,
          height: Math.round(36 * scale),
          fontFamily: headingFont,
          fontSize: Math.round(28 * scale),
          italic: true,
          color: textSub,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Left Comparison Copy',
          role: 'body',
          text: firstText,
          x: copyX,
          y: bodyAreaY,
          width: copyW,
          height: firstFit.height,
          fontFamily: bodyFont,
          fontSize: firstFit.fontSize,
          lineHeight: 1.42,
          color: textSub,
          zIndex: 12,
        }),
        makeShape({
          type: 'divider',
          name: 'Aura Horizontal Contrast Line',
          x: padX,
          y: ruleY,
          width: contentW,
          height: 1.5,
          fill: textMain,
          opacity: 0.35,
          zIndex: 8,
        }),
        makeText({
          type: 'text',
          name: 'Aura Compare Label B',
          role: 'kicker',
          text: 'Shift',
          x: padX,
          y: lowerY,
          width: leftLabelW,
          height: Math.round(36 * scale),
          fontFamily: headingFont,
          fontSize: Math.round(28 * scale),
          italic: true,
          fontWeight: 600,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Right Comparison Copy',
          role: 'body',
          text: secondText,
          x: copyX,
          y: lowerY,
          width: copyW,
          height: secondFit.height,
          fontFamily: bodyFont,
          fontSize: secondFit.fontSize,
          fontWeight: 500,
          lineHeight: 1.42,
          color: textMain,
          zIndex: 12,
        }),
      ];

      if (supporting && supporting.length > 22) {
        const sY = Math.min(lowerY + Math.max(firstFit.height, secondFit.height) + Math.round(20 * scale), bottomSafeY - Math.round(48 * scale));
        const sFit = fitTextBlock(supporting, contentW, Math.max(Math.round(40 * scale), bottomSafeY - sY), Math.round(21 * scale), Math.round(18 * scale), 1.35);
        els.push(
          makeText({
            type: 'text',
            name: 'Aura Comparison Takeaway',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: Math.min(sY, bottomSafeY - sFit.height),
            width: contentW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 600,
            color: textMain,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'statistics': {
      // Editorial serif stat column (Left oversized italic metric | Right serif context & pill indicators)
      const statMatch = headline.match(/([\d.,]+%|\d+[xX+]?)/);
      const statNumber = statMatch ? statMatch[1] : '3.4×';
      const leftW = Math.round(contentW * 0.42);
      const divX = padX + leftW + Math.round(22 * scale);
      const rightX = divX + Math.round(22 * scale);
      const rightW = contentW - leftW - Math.round(44 * scale);

      const startY = topSafeY + Math.round(64 * scale);
      const numFit = fitTextBlock(statNumber, leftW, Math.round(height * 0.25), Math.round(104 * scale), Math.round(58 * scale), 1.0);
      const headFit = fitTextBlock(headline, rightW, Math.round(height * 0.22), Math.round(44 * scale), Math.round(30 * scale), 1.12);
      const explain = body || 'Minimal editorial pacing deepens trust across every swipe.';
      const bodyFit = fitTextBlock(explain, rightW, Math.round(height * 0.26), Math.round(25 * scale), Math.round(19 * scale), 1.44);

      const totalRightH = headFit.height + Math.round(20 * scale) + bodyFit.height;

      return [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Aura Serif Metric',
          role: 'badge',
          text: statNumber,
          x: padX,
          y: startY,
          width: leftW,
          height: numFit.height,
          fontFamily: headingFont,
          fontSize: numFit.fontSize,
          fontWeight: 500,
          italic: true,
          lineHeight: 1.0,
          color: textMain,
          zIndex: 12,
        }),
        makeShape({
          type: 'divider',
          name: 'Aura Stat Divider',
          x: divX,
          y: startY,
          width: 1.5,
          height: Math.max(numFit.height, totalRightH),
          fill: textMain,
          opacity: 0.3,
          zIndex: 8,
        }),
        makeText({
          type: 'heading',
          name: 'Aura Stat Headline',
          role: 'headline',
          text: headline,
          x: rightX,
          y: startY,
          width: rightW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 500,
          lineHeight: 1.12,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Aura Stat Copy',
          role: 'body',
          text: explain,
          x: rightX,
          y: startY + headFit.height + Math.round(20 * scale),
          width: rightW,
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          lineHeight: 1.44,
          color: textSub,
          zIndex: 12,
        }),
      ];
    }

    case 'cta-closing': {
      const ctaLabel = supporting || 'save & revisit';
      const isLongCta = ctaLabel.length > 34;
      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.28), Math.round(64 * scale), Math.round(38 * scale), 1.1);
      const bodyCopy = body || 'Save this essay to revisit whenever you need quiet strategic clarity.';
      const bodyFit = fitTextBlock(bodyCopy, Math.round(contentW * 0.88), Math.round(height * 0.22), Math.round(27 * scale), Math.round(20 * scale), 1.44);
      const pillW = isLongCta
        ? contentW
        : Math.min(contentW, Math.max(Math.round(300 * scale), Math.round(ctaLabel.length * 14 * scale + 80 * scale)));
      const labelW = pillW - Math.round(48 * scale);
      const pillFit = fitTextBlock(ctaLabel, labelW, Math.round(height * 0.14), Math.round(22 * scale), Math.round(18 * scale), 1.32);
      const pillH = Math.max(Math.round(60 * scale), pillFit.height + Math.round(24 * scale));

      const totalH = headFit.height + Math.round(22 * scale) + bodyFit.height + Math.round(34 * scale) + pillH;
      const startY = topSafeY + Math.max(Math.round(24 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));
      const pillY = Math.min(startY + headFit.height + Math.round(22 * scale) + bodyFit.height + Math.round(34 * scale), bottomSafeY - pillH);

      return [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Aura CTA Serif Title',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 500,
          lineHeight: 1.1,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Aura CTA Body',
          role: 'body',
          text: bodyCopy,
          x: padX,
          y: startY + headFit.height + Math.round(22 * scale),
          width: Math.round(contentW * 0.88),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          lineHeight: 1.44,
          color: textSub,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Aura Closing Outlined Pill',
          x: padX,
          y: pillY,
          width: pillW,
          height: pillH,
          fill: 'transparent',
          stroke: textMain,
          strokeWidth: 2,
          borderRadius: 999,
          zIndex: 8,
        }),
        makeText({
          type: 'text',
          name: 'Aura Closing Pill Text',
          role: 'supporting',
          text: ctaLabel,
          x: padX + Math.round(24 * scale),
          y: pillY + Math.round((pillH - pillFit.height) / 2),
          width: labelW,
          height: pillFit.height,
          fontFamily: bodyFont,
          fontSize: pillFit.fontSize,
          fontWeight: 500,
          textAlign: 'center',
          lineHeight: 1.32,
          color: textMain,
          zIndex: 12,
        }),
      ];
    }

    case 'editorial-content':
    default: {
      // Asymmetric Magazine Content: Top italic serif index -> large Playfair headline -> indented right body column with delicate vertical rule
      const els: SlideElement[] = [...chromeEls];
      let cursorY = topSafeY + Math.round(14 * scale);

      els.push(
        makeText({
          type: 'text',
          name: 'Aura Chapter Index',
          role: 'badge',
          text: `${slideTwoDigit}  —`,
          x: padX,
          y: cursorY,
          width: Math.round(140 * scale),
          height: Math.round(34 * scale),
          fontFamily: headingFont,
          fontSize: Math.round(26 * scale),
          italic: true,
          fontWeight: 500,
          color: textSub,
          zIndex: 12,
        })
      );
      cursorY += Math.round(46 * scale);

      const headFit = fitTextBlock(headline, Math.round(contentW * 0.94), Math.round(height * 0.28), Math.round(58 * scale), Math.round(36 * scale), 1.1);
      els.push(
        makeText({
          type: 'heading',
          name: 'Aura Serif Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: cursorY,
          width: Math.round(contentW * 0.94),
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 500,
          lineHeight: 1.1,
          color: textMain,
          zIndex: 12,
        })
      );

      const ruleStartY = cursorY + headFit.height + Math.round(28 * scale);
      const indentOffset = Math.round(76 * scale);
      const bodyX = padX + indentOffset;
      const bodyW = contentW - indentOffset;
      const showSubheadline = Boolean(supporting && !useSupportAsAuraPill);
      const sFit = showSubheadline
        ? fitTextBlock(supporting, bodyW, Math.round(height * 0.12), Math.round(23 * scale), Math.round(18 * scale), 1.38)
        : null;
      const subH = sFit ? sFit.height + Math.round(16 * scale) : 0;
      const bodyText = body || 'Lead each paragraph with a measured editorial cadence and open negative space.';
      const bodyFit = fitTextBlock(
        bodyText,
        bodyW,
        Math.max(Math.round(90 * scale), bottomSafeY - ruleStartY - subH - Math.round(14 * scale)),
        Math.round(28 * scale),
        Math.round(20 * scale),
        1.48
      );
      const bodyStartY = ruleStartY + subH;

      els.push(
        makeShape({
          type: 'divider',
          name: 'Aura Indented Ink Rule',
          x: padX + Math.round(40 * scale),
          y: ruleStartY,
          width: 1.5,
          height: Math.max(Math.round(64 * scale), subH + bodyFit.height),
          fill: textMain,
          opacity: 0.35,
          zIndex: 8,
        })
      );

      if (sFit) {
        els.push(
          makeText({
            type: 'text',
            name: 'Aura Subheadline',
            role: 'supporting',
            text: supporting,
            x: bodyX,
            y: ruleStartY,
            width: bodyW,
            height: sFit.height,
            fontFamily: headingFont,
            fontSize: sFit.fontSize,
            italic: true,
            fontWeight: 500,
            color: textMain,
            zIndex: 12,
          })
        );
      }

      els.push(
        makeText({
          type: 'paragraph',
          name: 'Aura Indented Body',
          role: 'body',
          text: bodyText,
          x: bodyX,
          y: bodyStartY,
          width: bodyW,
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          lineHeight: 1.48,
          color: textSub,
          zIndex: 12,
        })
      );

      return els;
    }
  }
}

// ============================================================================
// BUILDER 4 — REFERENCE 4: ESPRESSO HIGHLIGHT (CENTERED CARAMEL PILL DECK)
// ============================================================================
function buildEspressoHighlightSlide(meta: ResolvedSlideMeta): SlideElement[] {
  const {
    layout,
    width,
    height,
    scale,
    padX,
    contentW,
    bg,
    textMain,
    textSub,
    accent,
    readableAccent,
    headingFont,
    bodyFont,
    slideIndex,
    totalSlides,
    projectTitle,
    headline,
    body,
    supporting,
    author,
    existingImage,
  } = meta;

  if (layout === 'full-image' && existingImage) {
    return renderFullBleedManualPhotoSlide(meta);
  }

  const dark = isDarkColor(bg);
  const useCustom = Boolean(meta.customPaletteOverride);
  const surfaceCardBg = useCustom
    ? meta.surfaceColor || (dark ? '#26211D' : '#F3ECE4')
    : dark
      ? '#28231F'
      : '#F3ECE4';
  const accentSurfaceBg = useCustom
    ? blendHexOverBackground(accent, bg, 0.14)
    : dark
      ? '#2E251D'
      : '#EFE3D3';
  const pillBg = useCustom
    ? getContrastRatio(accent, bg) >= 2.4
      ? accent
      : readableAccent
    : getContrastRatio('#9E6D41', bg) >= 3.2
      ? '#9E6D41'
      : '#1E1B18';
  const btnFill = useCustom
    ? meta.ctaBgColor || accent
    : getContrastRatio('#C89B6E', bg) >= 3.2
      ? '#C89B6E'
      : '#1E1B18';
  const btnTextColor = useCustom
    ? meta.ctaTextColor || pickReadableTextColor(btnFill, '#1E1B18', '#FFFFFF')
    : pickReadableTextColor(btnFill, '#1E1B18', '#FFFFFF');
  const cardBorder = useCustom
    ? getContrastRatio(accent, bg) >= 2.6
      ? accent
      : readableAccent
    : getContrastRatio('#C89B6E', bg) >= 3.0
      ? '#C89B6E'
      : '#9E6D41';

  const footerY = height - Math.round(92 * scale);
  const topLogo = buildSyncedTopLogoElement(meta);
  const topSafeY = Math.max(Math.round(82 * scale), topLogo.reservedTopY);
  const bottomSafeY = height - Math.round(126 * scale);
  const slideCounter = `${String(slideIndex + 1).padStart(2, '0')} / ${String(Math.max(totalSlides, 1)).padStart(2, '0')}`;
  const isCenterFooter = (meta.deckBranding?.footerAlign || 'left') === 'center';
  const secondaryW =
    layout === 'cta-closing'
      ? Math.round(110 * scale)
      : isCenterFooter
        ? Math.round(188 * scale)
        : Math.round(210 * scale);

  const footer = buildSyncedFooterBrandingElements({
    meta,
    defaultText: `${author.displayName}\n@${author.handle}`,
    footerY,
    textColor: textMain,
    fontSize: Math.round(18 * scale),
    fontWeight: 600,
    lineHeight: 1.28,
    secondaryWidth: secondaryW,
    maxWidthLeftRight: 0.48,
  });

  const chromeEls: SlideElement[] = [];
  if (topLogo.element) {
    chromeEls.push(topLogo.element);
  }
  chromeEls.push(...footer.elements);

  if (layout === 'cta-closing') {
    chromeEls.push(
      makeText({
        type: 'text',
        name: 'Espresso Slide Counter',
        role: 'badge',
        text: slideCounter,
        x: footer.secondaryX,
        y: footerY + Math.round(10 * scale),
        width: secondaryW,
        height: Math.round(32 * scale),
        fontFamily: bodyFont,
        fontSize: Math.round(18 * scale),
        fontWeight: 600,
        textAlign: footer.secondaryTextAlign,
        color: textSub,
        zIndex: 25,
      })
    );
  } else {
    const swipeBtnH = Math.round(52 * scale);
    chromeEls.push(
      makeShape({
        type: 'rect',
        name: 'Espresso Swipe Button',
        x: footer.secondaryX,
        y: footerY,
        width: secondaryW,
        height: swipeBtnH,
        fill: btnFill,
        borderRadius: 10,
        zIndex: 18,
      }),
      makeText({
        type: 'text',
        name: 'Espresso Swipe Label',
        role: 'badge',
        text: 'Swipe Right ›',
        x: footer.secondaryX + Math.round(10 * scale),
        y: footerY + Math.round(13 * scale),
        width: secondaryW - Math.round(20 * scale),
        height: Math.round(28 * scale),
        fontFamily: bodyFont,
        fontSize: Math.round(isCenterFooter ? 18 * scale : 19 * scale),
        fontWeight: 700,
        textAlign: 'center',
        color: btnTextColor,
        zIndex: 22,
      })
    );
  }

  if (layout === 'image-text' && existingImage) {
    return renderManualPhotoSplitSlide(meta, chromeEls, topSafeY, bottomSafeY);
  }

  switch (layout) {
    case 'editorial-cover': {
      // Ref 4 Cover: Centered caramel eyebrow -> centered 2-part caramel highlight headline -> centered creamy subtitle
      const kickerText =
        !body && supporting
          ? projectTitle || 'Editorial Playbook'
          : supporting && supporting.length <= 36
            ? supporting
            : projectTitle || 'Editorial Playbook';
      const kickerFit = fitTextBlock(kickerText, contentW, Math.round(44 * scale), Math.round(23 * scale), Math.round(18 * scale), 1.25);
      const leadCopy = body || supporting || 'Discover focused ideas framed clearly for immediate action.';
      const bodyFit = fitTextBlock(leadCopy, contentW - Math.round(64 * scale), Math.round(height * 0.22), Math.round(27 * scale), Math.round(21 * scale), 1.44);

      const measureHead = buildHighlightedHeadlineElements({
        headline,
        x: padX,
        startY: 0,
        width: contentW,
        maxHeight: Math.round(height * 0.36),
        preferredSize: Math.round(60 * scale),
        minSize: Math.round(38 * scale),
        headingFont,
        textColor: textMain,
        pillFill: pillBg,
        pillTextColor: '#FFFFFF',
        align: 'center',
        scale,
      });

      const extraNote = body && supporting && supporting.length > 36 ? supporting : '';
      const totalH = kickerFit.height + Math.round(20 * scale) + measureHead.bottomY + Math.round(26 * scale) + bodyFit.height + (extraNote ? Math.round(66 * scale) : 0);
      const startY = topSafeY + Math.max(Math.round(20 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      const positionedHead = buildHighlightedHeadlineElements({
        headline,
        x: padX,
        startY: startY + kickerFit.height + Math.round(20 * scale),
        width: contentW,
        maxHeight: Math.round(height * 0.36),
        preferredSize: Math.round(60 * scale),
        minSize: Math.round(38 * scale),
        headingFont,
        textColor: textMain,
        pillFill: pillBg,
        pillTextColor: '#FFFFFF',
        align: 'center',
        scale,
      });

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'text',
          name: 'Espresso Cover Eyebrow',
          role: 'kicker',
          text: kickerText,
          x: padX,
          y: startY,
          width: contentW,
          height: kickerFit.height,
          fontFamily: bodyFont,
          fontSize: kickerFit.fontSize,
          fontWeight: 600,
          textAlign: 'center',
          color: readableAccent,
          zIndex: 12,
        }),
        ...positionedHead.elements,
        makeText({
          type: body ? 'paragraph' : 'text',
          name: 'Espresso Cover Subtitle',
          role: body ? 'body' : 'supporting',
          text: leadCopy,
          x: padX + Math.round(32 * scale),
          y: positionedHead.bottomY + Math.round(26 * scale),
          width: contentW - Math.round(64 * scale),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          textAlign: 'center',
          lineHeight: 1.44,
          color: textSub,
          zIndex: 12,
        }),
      ];

      if (extraNote) {
        const sY = positionedHead.bottomY + Math.round(26 * scale) + bodyFit.height + Math.round(18 * scale);
        const sFit = fitTextBlock(extraNote, contentW - Math.round(48 * scale), Math.max(Math.round(40 * scale), bottomSafeY - sY), Math.round(21 * scale), Math.round(18 * scale), 1.35);
        els.push(
          makeText({
            type: 'text',
            name: 'Espresso Cover Note',
            role: 'supporting',
            text: extraNote,
            x: padX + Math.round(24 * scale),
            y: Math.min(sY, bottomSafeY - sFit.height),
            width: contentW - Math.round(48 * scale),
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 600,
            textAlign: 'center',
            color: readableAccent,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'big-typography':
    case 'full-image': {
      // Centered giant Caramel Highlight headline + clean subcopy
      const measure = buildHighlightedHeadlineElements({
        headline,
        x: padX,
        startY: 0,
        width: contentW,
        maxHeight: Math.round(height * 0.44),
        preferredSize: Math.round(70 * scale),
        minSize: Math.round(42 * scale),
        headingFont,
        textColor: textMain,
        pillFill: pillBg,
        pillTextColor: '#FFFFFF',
        align: 'center',
        scale,
      });
      const bodyFit = body
        ? fitTextBlock(body, contentW - Math.round(56 * scale), Math.round(height * 0.22), Math.round(28 * scale), Math.round(21 * scale), 1.42)
        : { fontSize: Math.round(26 * scale), height: 0 };
      const supportReserve = supporting ? Math.round(64 * scale) : 0;
      const totalH = measure.bottomY + (body ? Math.round(28 * scale) + bodyFit.height : 0) + supportReserve;
      const startY = topSafeY + Math.max(Math.round(20 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      const positioned = buildHighlightedHeadlineElements({
        headline,
        x: padX,
        startY,
        width: contentW,
        maxHeight: Math.round(height * 0.44),
        preferredSize: Math.round(70 * scale),
        minSize: Math.round(42 * scale),
        headingFont,
        textColor: textMain,
        pillFill: pillBg,
        pillTextColor: '#FFFFFF',
        align: 'center',
        scale,
      });

      const els: SlideElement[] = [...chromeEls, ...positioned.elements];
      let cursorY = positioned.bottomY + Math.round(28 * scale);
      if (body) {
        els.push(
          makeText({
            type: 'paragraph',
            name: 'Espresso Display Body',
            role: 'body',
            text: body,
            x: padX + Math.round(28 * scale),
            y: cursorY,
            width: contentW - Math.round(56 * scale),
            height: bodyFit.height,
            fontFamily: bodyFont,
            fontSize: bodyFit.fontSize,
            textAlign: 'center',
            lineHeight: 1.42,
            color: textSub,
            zIndex: 12,
          })
        );
        cursorY += bodyFit.height + Math.round(18 * scale);
      }
      if (supporting) {
        const sFit = fitTextBlock(supporting, contentW, Math.max(Math.round(40 * scale), bottomSafeY - cursorY), Math.round(21 * scale), Math.round(18 * scale), 1.35);
        els.push(
          makeText({
            type: 'text',
            name: 'Espresso Display Note',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: Math.min(cursorY, bottomSafeY - sFit.height),
            width: contentW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 600,
            textAlign: 'center',
            color: readableAccent,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'image-text': {
      // Centered Espresso Headline + Warm Caramel-Bordered Callout Banner + Body Copy Below
      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.22), Math.round(52 * scale), Math.round(34 * scale), 1.12);
      const calloutCopy = supporting || 'Core Framework Distinction';
      const innerCalloutW = contentW - Math.round(64 * scale);
      const calloutFit = fitTextBlock(calloutCopy, innerCalloutW, Math.round(height * 0.16), Math.round(24 * scale), Math.round(19 * scale), 1.38);
      const calloutH = Math.max(Math.round(74 * scale), calloutFit.height + Math.round(32 * scale));
      const bodyText = body || 'Clarify why this key principle matters and how to apply it cleanly.';
      const bodyFit = fitTextBlock(bodyText, contentW - Math.round(48 * scale), Math.round(height * 0.28), Math.round(27 * scale), Math.round(20 * scale), 1.44);

      const totalH = headFit.height + Math.round(26 * scale) + calloutH + Math.round(26 * scale) + bodyFit.height;
      const startY = topSafeY + Math.max(Math.round(20 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));
      const calloutY = startY + headFit.height + Math.round(26 * scale);
      const bodyY = calloutY + calloutH + Math.round(26 * scale);

      return [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Espresso Callout Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 700,
          textAlign: 'center',
          lineHeight: 1.12,
          color: textMain,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Espresso Callout Banner',
          x: padX,
          y: calloutY,
          width: contentW,
          height: calloutH,
          fill: accentSurfaceBg,
          stroke: cardBorder,
          strokeWidth: 1.5,
          borderRadius: 16,
          zIndex: 6,
        }),
        makeText({
          type: 'text',
          name: 'Espresso Callout Text',
          role: 'supporting',
          text: calloutCopy,
          x: padX + Math.round(32 * scale),
          y: calloutY + Math.round((calloutH - calloutFit.height) / 2),
          width: innerCalloutW,
          height: calloutFit.height,
          fontFamily: bodyFont,
          fontSize: calloutFit.fontSize,
          fontWeight: 700,
          textAlign: 'center',
          lineHeight: 1.38,
          color: readableAccent,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Espresso Callout Body',
          role: 'body',
          text: bodyText,
          x: padX + Math.round(24 * scale),
          y: bodyY,
          width: contentW - Math.round(48 * scale),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          textAlign: 'center',
          lineHeight: 1.44,
          color: textSub,
          zIndex: 12,
        }),
      ];
    }

    case 'quote': {
      // Centered Espresso Surface Card framed with Caramel stroke + Caramel pill tag
      const innerPad = Math.round(40 * scale);
      const innerW = contentW - innerPad * 2;
      const headFit = fitTextBlock(headline, innerW, Math.round(height * 0.3), Math.round(46 * scale), Math.round(30 * scale), 1.2);
      const subCopy = body || 'Practical strategy anchored in clear visual decisions.';
      const bodyFit = fitTextBlock(subCopy, innerW, Math.round(height * 0.2), Math.round(25 * scale), Math.round(19 * scale), 1.44);
      const tagText = 'KEY PERSPECTIVE';
      const tagW = Math.round(240 * scale);
      const tagH = Math.round(40 * scale);

      const extraNote = supporting || '';
      const extraFit = extraNote
        ? fitTextBlock(extraNote, innerW, Math.round(64 * scale), Math.round(21 * scale), Math.round(18 * scale), 1.35)
        : { fontSize: Math.round(21 * scale), height: 0 };

      const cardH = Math.round(38 * scale) + tagH + Math.round(24 * scale) + headFit.height + Math.round(22 * scale) + bodyFit.height + (extraNote ? Math.round(20 * scale) + extraFit.height : 0) + Math.round(38 * scale);
      const cardY = topSafeY + Math.max(Math.round(20 * scale), Math.round((bottomSafeY - topSafeY - cardH) / 2));

      const els: SlideElement[] = [
        ...chromeEls,
        makeShape({
          type: 'rect',
          name: 'Espresso Quote Card',
          x: padX,
          y: cardY,
          width: contentW,
          height: cardH,
          fill: surfaceCardBg,
          stroke: cardBorder,
          strokeWidth: 1.5,
          borderRadius: 24,
          zIndex: 6,
        }),
        makeShape({
          type: 'rect',
          name: 'Espresso Quote Tag Pill',
          x: Math.round((width - tagW) / 2),
          y: cardY + Math.round(34 * scale),
          width: tagW,
          height: tagH,
          fill: pillBg,
          borderRadius: 999,
          zIndex: 8,
        }),
        makeText({
          type: 'text',
          name: 'Espresso Quote Tag Text',
          role: 'kicker',
          text: tagText,
          x: Math.round((width - tagW) / 2),
          y: cardY + Math.round(41 * scale),
          width: tagW,
          height: Math.round(26 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(18 * scale),
          fontWeight: 700,
          letterSpacing: 60,
          textAlign: 'center',
          color: '#FFFFFF',
          zIndex: 12,
        }),
        makeText({
          type: 'heading',
          name: 'Espresso Quote Headline',
          role: 'headline',
          text: headline,
          x: padX + innerPad,
          y: cardY + Math.round(34 * scale) + tagH + Math.round(24 * scale),
          width: innerW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 700,
          textAlign: 'center',
          lineHeight: 1.2,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Espresso Quote Body',
          role: 'body',
          text: subCopy,
          x: padX + innerPad,
          y: cardY + Math.round(34 * scale) + tagH + Math.round(46 * scale) + headFit.height,
          width: innerW,
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          textAlign: 'center',
          lineHeight: 1.44,
          color: textSub,
          zIndex: 12,
        }),
      ];

      if (extraNote) {
        const sY = cardY + Math.round(34 * scale) + tagH + Math.round(46 * scale) + headFit.height + bodyFit.height + Math.round(18 * scale);
        els.push(
          makeText({
            type: 'text',
            name: 'Espresso Quote Supporting',
            role: 'supporting',
            text: extraNote,
            x: padX + innerPad,
            y: sY,
            width: innerW,
            height: extraFit.height,
            fontFamily: bodyFont,
            fontSize: extraFit.fontSize,
            fontWeight: 600,
            textAlign: 'center',
            color: readableAccent,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'numbered-list': {
      // Centered Headline + Stacked Warm Espresso Surface Cards with Solid Caramel Step Badges
      const points = extractListPoints(body);
      const headY = topSafeY + Math.round(10 * scale);
      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.16), Math.round(46 * scale), Math.round(32 * scale), 1.12);
      const supportReserve = supporting ? Math.round(70 * scale) : 0;
      const startY = headY + headFit.height + Math.round(24 * scale);
      const gapY = Math.round(16 * scale);
      const availH = Math.max(Math.round(340 * scale), bottomSafeY - supportReserve - startY - Math.round(12 * scale));
      const cardH = Math.max(Math.round(92 * scale), Math.floor((availH - gapY * (points.length - 1)) / points.length));
      const badgeW = Math.round(52 * scale);
      const cardPadX = Math.round(22 * scale);
      const textX = padX + cardPadX + badgeW + Math.round(18 * scale);
      const itemW = contentW - cardPadX * 2 - badgeW - Math.round(18 * scale);

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Espresso List Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: headY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 700,
          textAlign: 'center',
          lineHeight: 1.12,
          color: textMain,
          zIndex: 12,
        }),
      ];

      points.forEach((pt, idx) => {
        const cardY = startY + idx * (cardH + gapY);
        const itemFit = fitTextBlock(pt, itemW, cardH - Math.round(20 * scale), Math.round(25 * scale), Math.round(19 * scale), 1.36);

        els.push(
          makeShape({
            type: 'rect',
            name: `Espresso Step Card ${idx + 1}`,
            x: padX,
            y: cardY,
            width: contentW,
            height: cardH,
            fill: surfaceCardBg,
            stroke: cardBorder,
            strokeWidth: 1,
            borderRadius: 16,
            zIndex: 6,
          }),
          makeShape({
            type: 'rect',
            name: `Espresso Step Badge ${idx + 1}`,
            x: padX + cardPadX,
            y: cardY + Math.round((cardH - badgeW) / 2),
            width: badgeW,
            height: badgeW,
            fill: pillBg,
            borderRadius: 12,
            zIndex: 8,
          }),
          makeText({
            type: 'text',
            name: `Espresso Step Num ${idx + 1}`,
            role: 'badge',
            text: String(idx + 1).padStart(2, '0'),
            x: padX + cardPadX,
            y: cardY + Math.round((cardH - Math.round(28 * scale)) / 2),
            width: badgeW,
            height: Math.round(28 * scale),
            fontFamily: headingFont,
            fontSize: Math.round(21 * scale),
            fontWeight: 800,
            textAlign: 'center',
            color: '#FFFFFF',
            zIndex: 12,
          }),
          makeText({
            type: 'paragraph',
            name: `List Item ${idx + 1}`,
            role: 'body',
            text: pt,
            x: textX,
            y: cardY + Math.round((cardH - itemFit.height) / 2),
            width: itemW,
            height: itemFit.height,
            fontFamily: bodyFont,
            fontSize: itemFit.fontSize,
            fontWeight: 500,
            lineHeight: 1.36,
            color: textMain,
            zIndex: 12,
          })
        );
      });

      if (supporting) {
        const sY = Math.min(startY + points.length * (cardH + gapY) + Math.round(4 * scale), bottomSafeY - Math.round(48 * scale));
        const sFit = fitTextBlock(supporting, contentW, Math.max(Math.round(40 * scale), bottomSafeY - sY), Math.round(21 * scale), Math.round(18 * scale), 1.35);
        els.push(
          makeText({
            type: 'text',
            name: 'Espresso List Note',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: Math.min(sY, bottomSafeY - sFit.height),
            width: contentW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 600,
            textAlign: 'center',
            color: readableAccent,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'comparison': {
      // Side-by-side Rounded Espresso Surface Cards (Muted Option vs Caramel-Bordered Option)
      const [leftCopy, rightCopy] = splitComparisonParts(body);
      const headY = topSafeY + Math.round(10 * scale);
      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.16), Math.round(46 * scale), Math.round(32 * scale), 1.12);
      const supportReserve = supporting ? Math.round(70 * scale) : 0;
      const cardsY = headY + headFit.height + Math.round(28 * scale);
      const gap = Math.round(24 * scale);
      const colW = Math.round((contentW - gap) / 2);
      const cardH = Math.max(Math.round(320 * scale), bottomSafeY - supportReserve - cardsY - Math.round(16 * scale));
      const padInner = Math.round(24 * scale);
      const innerW = colW - padInner * 2;
      const innerMaxH = cardH - Math.round(92 * scale);

      const leftFit = fitTextBlock(leftCopy, innerW, innerMaxH, Math.round(24 * scale), Math.round(19 * scale), 1.42);
      const rightFit = fitTextBlock(rightCopy, innerW, innerMaxH, Math.round(24 * scale), Math.round(19 * scale), 1.42);

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Espresso Comparison Title',
          role: 'headline',
          text: headline,
          x: padX,
          y: headY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 700,
          textAlign: 'center',
          lineHeight: 1.12,
          color: textMain,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Comparison Muted Card',
          x: padX,
          y: cardsY,
          width: colW,
          height: cardH,
          fill: surfaceCardBg,
          borderRadius: 20,
          zIndex: 6,
        }),
        makeText({
          type: 'text',
          name: 'Compare Header Left',
          role: 'kicker',
          text: 'COMMON',
          x: padX + padInner,
          y: cardsY + Math.round(24 * scale),
          width: innerW,
          height: Math.round(30 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(19 * scale),
          fontWeight: 700,
          letterSpacing: 90,
          color: textSub,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Left Comparison Copy',
          role: 'body',
          text: leftCopy,
          x: padX + padInner,
          y: cardsY + Math.round(68 * scale),
          width: innerW,
          height: leftFit.height,
          fontFamily: bodyFont,
          fontSize: leftFit.fontSize,
          lineHeight: 1.42,
          color: textSub,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Comparison Highlight Card',
          x: padX + colW + gap,
          y: cardsY,
          width: colW,
          height: cardH,
          fill: accentSurfaceBg,
          stroke: cardBorder,
          strokeWidth: 2,
          borderRadius: 20,
          zIndex: 6,
        }),
        makeText({
          type: 'text',
          name: 'Compare Header Right',
          role: 'kicker',
          text: 'FRAMEWORK',
          x: padX + colW + gap + padInner,
          y: cardsY + Math.round(24 * scale),
          width: innerW,
          height: Math.round(30 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(19 * scale),
          fontWeight: 700,
          letterSpacing: 90,
          color: readableAccent,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Right Comparison Copy',
          role: 'body',
          text: rightCopy,
          x: padX + colW + gap + padInner,
          y: cardsY + Math.round(68 * scale),
          width: innerW,
          height: rightFit.height,
          fontFamily: bodyFont,
          fontSize: rightFit.fontSize,
          fontWeight: 600,
          lineHeight: 1.42,
          color: textMain,
          zIndex: 12,
        }),
      ];

      if (supporting) {
        const sY = Math.min(cardsY + cardH + Math.round(18 * scale), bottomSafeY - Math.round(48 * scale));
        const sFit = fitTextBlock(supporting, contentW, Math.max(Math.round(40 * scale), bottomSafeY - sY), Math.round(21 * scale), Math.round(18 * scale), 1.35);
        els.push(
          makeText({
            type: 'text',
            name: 'Espresso Comparison Note',
            role: 'supporting',
            text: supporting,
            x: padX,
            y: Math.min(sY, bottomSafeY - sFit.height),
            width: contentW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 600,
            textAlign: 'center',
            color: readableAccent,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'statistics': {
      // Centered giant Caramel Pill Metric + Centered Headline + Centered Capsule Progress Bars
      const statMatch = headline.match(/([\d.,]+%|\d+[xX+]?)/);
      const statNumber = statMatch ? statMatch[1] : '3.2×';
      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.16), Math.round(44 * scale), Math.round(32 * scale), 1.14);
      const explain = body || 'Focused strategic benchmarks keep teams aligned on outcomes.';
      const bodyFit = fitTextBlock(explain, contentW - Math.round(64 * scale), Math.round(height * 0.18), Math.round(25 * scale), Math.round(19 * scale), 1.42);

      const pillStatW = Math.min(Math.round(340 * scale), Math.max(Math.round(200 * scale), Math.round(statNumber.length * 48 * scale + 72 * scale)));
      const pillStatH = Math.round(108 * scale);
      const barW = Math.round(contentW * 0.82);
      const barH = Math.round(18 * scale);
      const barGap = Math.round(14 * scale);

      const totalH = pillStatH + Math.round(24 * scale) + headFit.height + Math.round(18 * scale) + bodyFit.height + Math.round(26 * scale) + barH * 3 + barGap * 2;
      const startY = topSafeY + Math.max(Math.round(18 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      const headlineY = startY + pillStatH + Math.round(24 * scale);
      const bodyY = headlineY + headFit.height + Math.round(18 * scale);
      const barStartY = bodyY + bodyFit.height + Math.round(26 * scale);
      const barX = Math.round((width - barW) / 2);

      const els: SlideElement[] = [
        ...chromeEls,
        makeShape({
          type: 'rect',
          name: 'Espresso Stat Pill',
          x: Math.round((width - pillStatW) / 2),
          y: startY,
          width: pillStatW,
          height: pillStatH,
          fill: pillBg,
          borderRadius: 24,
          zIndex: 8,
        }),
        makeText({
          type: 'heading',
          name: 'Espresso Big Metric',
          role: 'badge',
          text: statNumber,
          x: Math.round((width - pillStatW) / 2) + Math.round(16 * scale),
          y: startY + Math.round(14 * scale),
          width: pillStatW - Math.round(32 * scale),
          height: Math.round(80 * scale),
          fontFamily: headingFont,
          fontSize: Math.round(68 * scale),
          fontWeight: 800,
          textAlign: 'center',
          color: '#FFFFFF',
          zIndex: 12,
        }),
        makeText({
          type: 'heading',
          name: 'Espresso Stat Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: headlineY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 700,
          textAlign: 'center',
          lineHeight: 1.14,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Espresso Stat Body',
          role: 'body',
          text: explain,
          x: padX + Math.round(32 * scale),
          y: bodyY,
          width: contentW - Math.round(64 * scale),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          textAlign: 'center',
          lineHeight: 1.42,
          color: textSub,
          zIndex: 12,
        }),
      ];

      [0.82, 0.64, 0.48].forEach((ratioW, idx) => {
        const yPos = barStartY + idx * (barH + barGap);
        els.push(
          makeShape({
            type: 'rect',
            name: `Espresso Bar Track ${idx + 1}`,
            x: barX,
            y: yPos,
            width: barW,
            height: barH,
            fill: surfaceCardBg,
            borderRadius: 999,
            zIndex: 6,
          }),
          makeShape({
            type: 'rect',
            name: `Espresso Bar Value ${idx + 1}`,
            x: barX,
            y: yPos,
            width: Math.round(barW * ratioW),
            height: barH,
            fill: idx === 1 ? accent : readableAccent,
            borderRadius: 999,
            zIndex: 8,
          })
        );
      });

      return els;
    }

    case 'cta-closing': {
      // Centered caramel eyebrow + centered 2-part caramel highlight headline + centered body + wide solid Caramel CTA button
      const ctaLabel = supporting || 'Save & Share Playbook ›';
      const isLongCta = ctaLabel.length > 38;
      const eyebrowFit = fitTextBlock('KEY TAKEAWAY', contentW, Math.round(38 * scale), Math.round(20 * scale), Math.round(18 * scale), 1.25);

      const headMeasure = buildHighlightedHeadlineElements({
        headline,
        x: padX,
        startY: 0,
        width: contentW,
        maxHeight: Math.round(height * 0.28),
        preferredSize: Math.round(54 * scale),
        minSize: Math.round(36 * scale),
        headingFont,
        textColor: textMain,
        pillFill: pillBg,
        pillTextColor: '#FFFFFF',
        align: 'center',
        scale,
      });

      const bodyCopy = body || 'Bookmark this framework and share it with someone building alongside you.';
      const bodyFit = fitTextBlock(bodyCopy, contentW - Math.round(48 * scale), Math.round(height * 0.2), Math.round(27 * scale), Math.round(20 * scale), 1.42);
      const boxW = isLongCta
        ? contentW
        : Math.min(contentW, Math.max(Math.round(400 * scale), Math.round(ctaLabel.length * 16 * scale + 88 * scale)));
      const labelW = boxW - Math.round(52 * scale);
      const labelFit = fitTextBlock(ctaLabel, labelW, Math.round(height * 0.16), Math.round(24 * scale), Math.round(18 * scale), 1.35);
      const boxH = Math.max(Math.round(70 * scale), labelFit.height + Math.round(32 * scale));

      const totalH = eyebrowFit.height + Math.round(18 * scale) + headMeasure.bottomY + Math.round(22 * scale) + bodyFit.height + Math.round(28 * scale) + boxH;
      const startY = topSafeY + Math.max(Math.round(16 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      const headEls = buildHighlightedHeadlineElements({
        headline,
        x: padX,
        startY: startY + eyebrowFit.height + Math.round(18 * scale),
        width: contentW,
        maxHeight: Math.round(height * 0.28),
        preferredSize: Math.round(54 * scale),
        minSize: Math.round(36 * scale),
        headingFont,
        textColor: textMain,
        pillFill: pillBg,
        pillTextColor: '#FFFFFF',
        align: 'center',
        scale,
      });

      const bY = headEls.bottomY + Math.round(22 * scale);
      const boxY = Math.min(bY + bodyFit.height + Math.round(28 * scale), bottomSafeY - boxH);

      return [
        ...chromeEls,
        makeText({
          type: 'text',
          name: 'Espresso CTA Eyebrow',
          role: 'kicker',
          text: 'KEY TAKEAWAY',
          x: padX,
          y: startY,
          width: contentW,
          height: eyebrowFit.height,
          fontFamily: bodyFont,
          fontSize: eyebrowFit.fontSize,
          fontWeight: 700,
          letterSpacing: 110,
          textAlign: 'center',
          color: readableAccent,
          zIndex: 12,
        }),
        ...headEls.elements,
        makeText({
          type: 'paragraph',
          name: 'Espresso CTA Body',
          role: 'body',
          text: bodyCopy,
          x: padX + Math.round(24 * scale),
          y: bY,
          width: contentW - Math.round(48 * scale),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          textAlign: 'center',
          lineHeight: 1.42,
          color: textSub,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Espresso CTA Button',
          x: Math.round((width - boxW) / 2),
          y: boxY,
          width: boxW,
          height: boxH,
          fill: btnFill,
          borderRadius: isLongCta ? 18 : 12,
          zIndex: 8,
        }),
        makeText({
          type: 'text',
          name: 'Espresso CTA Label',
          role: 'supporting',
          text: ctaLabel,
          x: Math.round((width - labelW) / 2),
          y: boxY + Math.round((boxH - labelFit.height) / 2),
          width: labelW,
          height: labelFit.height,
          fontFamily: bodyFont,
          fontSize: labelFit.fontSize,
          fontWeight: 700,
          textAlign: 'center',
          lineHeight: 1.35,
          color: btnTextColor,
          zIndex: 12,
        }),
      ];
    }

    case 'editorial-content':
    default: {
      // Centered Step Pill + Centered 2-Part Highlight Headline + Framed Espresso Insight Panel
      const badgeLabel = `STEP ${String(slideIndex + 1).padStart(2, '0')}`;
      const badgeW = Math.round(140 * scale);
      const badgeH = Math.round(38 * scale);

      const headMeasure = buildHighlightedHeadlineElements({
        headline,
        x: padX,
        startY: 0,
        width: contentW,
        maxHeight: Math.round(height * 0.25),
        preferredSize: Math.round(48 * scale),
        minSize: Math.round(32 * scale),
        headingFont,
        textColor: textMain,
        pillFill: pillBg,
        pillTextColor: '#FFFFFF',
        align: 'center',
        scale,
      });

      const bodyText = body || 'Clarify one actionable principle inside this focused card panel.';
      const cardPadX = Math.round(36 * scale);
      const cardInnerW = contentW - cardPadX * 2;
      const bodyFit = fitTextBlock(bodyText, cardInnerW, Math.round(height * 0.28), Math.round(26 * scale), Math.round(20 * scale), 1.44);
      const sFit = supporting
        ? fitTextBlock(supporting, cardInnerW, Math.round(height * 0.11), Math.round(22 * scale), Math.round(18 * scale), 1.35)
        : { fontSize: Math.round(22 * scale), height: 0 };

      const cardH = Math.round(28 * scale) + (supporting ? sFit.height + Math.round(16 * scale) : 0) + bodyFit.height + Math.round(28 * scale);
      const totalH = badgeH + Math.round(18 * scale) + headMeasure.bottomY + Math.round(28 * scale) + cardH;
      const startY = topSafeY + Math.max(Math.round(16 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      const headEls = buildHighlightedHeadlineElements({
        headline,
        x: padX,
        startY: startY + badgeH + Math.round(18 * scale),
        width: contentW,
        maxHeight: Math.round(height * 0.25),
        preferredSize: Math.round(48 * scale),
        minSize: Math.round(32 * scale),
        headingFont,
        textColor: textMain,
        pillFill: pillBg,
        pillTextColor: '#FFFFFF',
        align: 'center',
        scale,
      });

      const cardY = Math.min(headEls.bottomY + Math.round(26 * scale), bottomSafeY - cardH);

      const els: SlideElement[] = [
        ...chromeEls,
        makeShape({
          type: 'rect',
          name: 'Espresso Step Pill',
          x: Math.round((width - badgeW) / 2),
          y: startY,
          width: badgeW,
          height: badgeH,
          fill: pillBg,
          borderRadius: 999,
          zIndex: 8,
        }),
        makeText({
          type: 'text',
          name: 'Espresso Step Label',
          role: 'badge',
          text: badgeLabel,
          x: Math.round((width - badgeW) / 2),
          y: startY + Math.round(6 * scale),
          width: badgeW,
          height: Math.round(26 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(18 * scale),
          fontWeight: 700,
          letterSpacing: 80,
          textAlign: 'center',
          color: '#FFFFFF',
          zIndex: 12,
        }),
        ...headEls.elements,
        makeShape({
          type: 'rect',
          name: 'Espresso Content Card',
          x: padX,
          y: cardY,
          width: contentW,
          height: cardH,
          fill: surfaceCardBg,
          stroke: cardBorder,
          strokeWidth: 1,
          borderRadius: 20,
          zIndex: 6,
        }),
      ];

      let cardTextY = cardY + Math.round(28 * scale);
      if (supporting) {
        els.push(
          makeText({
            type: 'text',
            name: 'Espresso Card Subheadline',
            role: 'supporting',
            text: supporting,
            x: padX + cardPadX,
            y: cardTextY,
            width: cardInnerW,
            height: sFit.height,
            fontFamily: bodyFont,
            fontSize: sFit.fontSize,
            fontWeight: 700,
            textAlign: 'center',
            color: readableAccent,
            zIndex: 12,
          })
        );
        cardTextY += sFit.height + Math.round(16 * scale);
      }

      els.push(
        makeText({
          type: 'paragraph',
          name: 'Espresso Card Body',
          role: 'body',
          text: bodyText,
          x: padX + cardPadX,
          y: cardTextY,
          width: cardInnerW,
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          textAlign: 'center',
          lineHeight: 1.44,
          color: textSub,
          zIndex: 12,
        })
      );

      return els;
    }
  }
}

// ============================================================================
// BUILDER 5 — DESIGNER THEME SYSTEM (6 ADDITIONAL CURATED THEME ARCHITECTURES)
// ============================================================================
type DesignerThemeKey =
  | 'editorial-ivory'
  | 'cobalt-blueprint'
  | 'terracotta-warm'
  | 'sage-minimal'
  | 'midnight-neon'
  | 'crimson-press';

interface DesignerThemeSpec {
  align: 'left' | 'center';
  eyebrowShape: 'pill' | 'rule' | 'tag';
  cardRadius: number;
  headlineTransform: 'none' | 'uppercase';
  headlineWeight: number;
  lightSurface: string;
  darkSurface: string;
  lightBorder: string;
  darkBorder: string;
}

const DESIGNER_THEME_SPECS: Record<DesignerThemeKey, DesignerThemeSpec> = {
  'editorial-ivory': {
    align: 'center',
    eyebrowShape: 'pill',
    cardRadius: 18,
    headlineTransform: 'none',
    headlineWeight: 700,
    lightSurface: '#FFFFFF',
    darkSurface: '#22312C',
    lightBorder: '#DDD6C7',
    darkBorder: '#344B43',
  },
  'cobalt-blueprint': {
    align: 'left',
    eyebrowShape: 'tag',
    cardRadius: 12,
    headlineTransform: 'uppercase',
    headlineWeight: 700,
    lightSurface: '#EFF6FF',
    darkSurface: '#16358A',
    lightBorder: '#BFDBFE',
    darkBorder: '#2A4FB3',
  },
  'terracotta-warm': {
    align: 'center',
    eyebrowShape: 'rule',
    cardRadius: 20,
    headlineTransform: 'none',
    headlineWeight: 700,
    lightSurface: '#FCF8F4',
    darkSurface: '#9A3B1C',
    lightBorder: '#E7D8CB',
    darkBorder: '#D26B48',
  },
  'sage-minimal': {
    align: 'center',
    eyebrowShape: 'pill',
    cardRadius: 22,
    headlineTransform: 'none',
    headlineWeight: 700,
    lightSurface: '#FFFFFF',
    darkSurface: '#26423A',
    lightBorder: '#D2DDD4',
    darkBorder: '#3C6157',
  },
  'midnight-neon': {
    align: 'left',
    eyebrowShape: 'pill',
    cardRadius: 14,
    headlineTransform: 'uppercase',
    headlineWeight: 800,
    lightSurface: '#F8FAFC',
    darkSurface: '#131A2A',
    lightBorder: '#CBD5E1',
    darkBorder: '#26324B',
  },
  'crimson-press': {
    align: 'center',
    eyebrowShape: 'rule',
    cardRadius: 8,
    headlineTransform: 'none',
    headlineWeight: 700,
    lightSurface: '#FFFFFF',
    darkSurface: '#202024',
    lightBorder: '#E5E0DA',
    darkBorder: '#383840',
  },
};

function buildDesignerThemeSlide(meta: ResolvedSlideMeta, themeKey: DesignerThemeKey): SlideElement[] {
  const spec = DESIGNER_THEME_SPECS[themeKey];
  const {
    layout,
    width,
    height,
    scale,
    padX,
    contentW,
    bg,
    textMain,
    textSub,
    accent,
    readableAccent,
    headingFont,
    bodyFont,
    slideIndex,
    totalSlides,
    headline,
    body,
    supporting,
    projectTitle,
    author,
    existingImage,
  } = meta;

  if (layout === 'full-image' && existingImage) {
    return renderFullBleedManualPhotoSlide(meta);
  }

  const dark = isDarkColor(bg);
  const surfaceBg = dark ? spec.darkSurface : spec.lightSurface;
  const borderCol = dark ? spec.darkBorder : spec.lightBorder;
  const pillFill = accent;
  const pillText = pickReadableTextColor(pillFill, '#111111', '#FFFFFF');

  const slideTwoDigit = String(slideIndex + 1).padStart(2, '0');
  const totalTwoDigit = String(Math.max(totalSlides, 1)).padStart(2, '0');
  const topLogo = buildSyncedTopLogoElement(meta);
  const topSafeY = Math.max(Math.round(74 * scale), topLogo.reservedTopY);
  const footerY = height - Math.round(84 * scale);
  const bottomSafeY = height - Math.round(112 * scale);

  const counterW = Math.round(110 * scale);
  const footer = buildSyncedFooterBrandingElements({
    meta,
    defaultText: `@${author.handle} • ${projectTitle}`,
    footerY,
    textColor: textSub,
    fontSize: Math.round(16 * scale),
    fontWeight: 600,
    lineHeight: 1.28,
    accentBarColor: spec.align === 'left' ? readableAccent : undefined,
    secondaryWidth: counterW,
    maxWidthLeftRight: 0.58,
  });

  const chromeEls: SlideElement[] = [];
  if (topLogo.element) chromeEls.push(topLogo.element);

  if (themeKey === 'crimson-press' || themeKey === 'cobalt-blueprint' || themeKey === 'editorial-ivory') {
    const leftMeta =
      themeKey === 'editorial-ivory'
        ? (author.handle || projectTitle).toUpperCase()
        : projectTitle.toUpperCase();
    chromeEls.push(
      makeText({
        type: 'text',
        name: 'Top Header Meta',
        role: 'badge',
        text: leftMeta,
        x: topLogo.element && topLogo.placement === 'top-left' ? topLogo.element.x + topLogo.element.width + Math.round(16 * scale) : padX,
        y: Math.round(42 * scale),
        width: Math.round(contentW * 0.56),
        height: Math.round(24 * scale),
        fontFamily: bodyFont,
        fontSize: Math.round(15 * scale),
        fontWeight: 700,
        letterSpacing: 70,
        color: textSub,
        zIndex: 25,
      })
    );
    if (themeKey === 'editorial-ivory') {
      chromeEls.push(
        makeText({
          type: 'text',
          name: 'Top Header Counter',
          role: 'badge',
          text: `${slideTwoDigit} / ${totalTwoDigit} — ${projectTitle.slice(0, 22).toUpperCase()}`,
          x: width - padX - Math.round(360 * scale),
          y: Math.round(42 * scale),
          width: Math.round(360 * scale),
          height: Math.round(24 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(14 * scale),
          fontWeight: 600,
          letterSpacing: 60,
          textAlign: 'right',
          color: textSub,
          zIndex: 25,
        }),
        makeShape({
          type: 'rect',
          name: 'Top Header Rule',
          x: padX,
          y: Math.round(78 * scale),
          width: contentW,
          height: 1.5,
          fill: borderCol,
          zIndex: 18,
        }),
        makeShape({
          type: 'rect',
          name: 'Footer Hairline Rule',
          x: padX,
          y: footerY - Math.round(14 * scale),
          width: contentW,
          height: 1.5,
          fill: borderCol,
          zIndex: 18,
        })
      );
    }
  }

  chromeEls.push(
    ...footer.elements,
    makeText({
      type: 'text',
      name: 'Slide Index Counter',
      role: 'badge',
      text: themeKey === 'editorial-ivory' ? '• SWIPE →' : `${slideTwoDigit} / ${totalTwoDigit}`,
      x: footer.secondaryX,
      y: footerY + Math.round(6 * scale),
      width: counterW,
      height: Math.round(28 * scale),
      fontFamily: bodyFont,
      fontSize: Math.round(16 * scale),
      fontWeight: 700,
      textAlign: footer.secondaryTextAlign,
      color: readableAccent,
      zIndex: 25,
    })
  );

  if (layout === 'image-text' && existingImage) {
    return renderManualPhotoSplitSlide(meta, chromeEls, topSafeY, bottomSafeY);
  }

  const pushEyebrow = (label: string, y: number): { els: SlideElement[]; nextY: number } => {
    const clean = label.trim() || `SLIDE ${slideTwoDigit}`;
    const pillW = Math.min(contentW, Math.max(Math.round(200 * scale), Math.round(clean.length * 13 * scale + 56 * scale)));
    const pillX = spec.align === 'center' ? Math.round((width - pillW) / 2) : padX;

    if (spec.eyebrowShape === 'pill') {
      const h = Math.round(40 * scale);
      return {
        els: [
          makeShape({
            type: 'rect',
            name: 'Theme Eyebrow Pill',
            x: pillX,
            y,
            width: pillW,
            height: h,
            fill: pillFill,
            borderRadius: 999,
            zIndex: 8,
          }),
          makeText({
            type: 'text',
            name: 'Theme Eyebrow Text',
            role: 'kicker',
            text: clean.toUpperCase(),
            x: pillX + Math.round(14 * scale),
            y: y + Math.round(7 * scale),
            width: pillW - Math.round(28 * scale),
            height: Math.round(26 * scale),
            fontFamily: bodyFont,
            fontSize: Math.round(18 * scale),
            fontWeight: 700,
            letterSpacing: 60,
            textAlign: 'center',
            color: pillText,
            zIndex: 12,
          }),
        ],
        nextY: y + h + Math.round(20 * scale),
      };
    }

    if (spec.eyebrowShape === 'tag') {
      const barW = Math.round(8 * scale);
      const h = Math.round(34 * scale);
      return {
        els: [
          makeShape({
            type: 'rect',
            name: 'Theme Eyebrow Bar',
            x: padX,
            y,
            width: barW,
            height: h,
            fill: pillFill,
            borderRadius: 2,
            zIndex: 8,
          }),
          makeText({
            type: 'text',
            name: 'Theme Eyebrow Text',
            role: 'kicker',
            text: clean.toUpperCase(),
            x: padX + barW + Math.round(12 * scale),
            y: y + Math.round(4 * scale),
            width: contentW - barW - Math.round(12 * scale),
            height: Math.round(26 * scale),
            fontFamily: bodyFont,
            fontSize: Math.round(18 * scale),
            fontWeight: 700,
            letterSpacing: 70,
            color: readableAccent,
            zIndex: 12,
          }),
        ],
        nextY: y + h + Math.round(18 * scale),
      };
    }

    // 'rule' style
    const ruleW = Math.round(72 * scale);
    const ruleX = spec.align === 'center' ? Math.round((width - ruleW) / 2) : padX;
    return {
      els: [
        makeText({
          type: 'text',
          name: 'Theme Eyebrow Text',
          role: 'kicker',
          text: clean.toUpperCase(),
          x: padX,
          y,
          width: contentW,
          height: Math.round(26 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(18 * scale),
          fontWeight: 700,
          letterSpacing: 80,
          textAlign: spec.align,
          color: readableAccent,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Theme Eyebrow Rule',
          x: ruleX,
          y: y + Math.round(34 * scale),
          width: ruleW,
          height: 3,
          fill: readableAccent,
          borderRadius: 2,
          zIndex: 8,
        }),
      ],
      nextY: y + Math.round(54 * scale),
    };
  };

  switch (layout) {
    case 'editorial-cover':
    case 'big-typography':
    case 'full-image': {
      const displayW = spec.align === 'center' ? Math.round(contentW * 0.92) : contentW;
      const displayX = spec.align === 'center' ? Math.round((width - displayW) / 2) : padX;
      const headFit = fitTextBlock(
        headline,
        displayW,
        Math.round(height * 0.34),
        Math.round(layout === 'big-typography' ? 64 * scale : 58 * scale),
        Math.round(38 * scale),
        1.12,
        0,
        spec.headlineTransform === 'uppercase'
      );
      const coverCopy = body || supporting || 'Structured editorial carousel framework.';
      const bodyFit = fitTextBlock(
        coverCopy,
        Math.round(displayW * 0.88),
        Math.round(height * 0.24),
        Math.round(26 * scale),
        Math.round(18 * scale),
        1.45
      );
      const bodyX = spec.align === 'center' ? Math.round((width - Math.round(displayW * 0.88)) / 2) : padX;

      const ey = pushEyebrow(supporting && body ? supporting : projectTitle, 0);
      const totalH = ey.nextY + headFit.height + Math.round(22 * scale) + bodyFit.height;
      const startY = topSafeY + Math.max(Math.round(20 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));
      const actualEy = pushEyebrow(supporting && body ? supporting : projectTitle, startY);

      return [
        ...chromeEls,
        ...actualEy.els,
        makeText({
          type: 'heading',
          name: 'Cover Display Headline',
          role: 'headline',
          text: headline,
          x: displayX,
          y: actualEy.nextY,
          width: displayW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: spec.headlineWeight,
          textTransform: spec.headlineTransform,
          textAlign: spec.align,
          lineHeight: 1.12,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Cover Supporting Copy',
          role: 'body',
          text: coverCopy,
          x: bodyX,
          y: actualEy.nextY + headFit.height + Math.round(22 * scale),
          width: Math.round(displayW * 0.88),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          textAlign: spec.align,
          lineHeight: 1.45,
          color: textSub,
          zIndex: 12,
        }),
      ];
    }

    case 'quote': {
      const qW = Math.round(contentW * 0.86);
      const qX = Math.round((width - qW) / 2);
      const qFit = fitTextBlock(`“${headline}”`, qW, Math.round(height * 0.36), Math.round(44 * scale), Math.round(28 * scale), 1.24);
      const noteText = body || supporting || `— ${author.displayName}`;
      const noteFit = fitTextBlock(noteText, qW, Math.round(height * 0.14), Math.round(23 * scale), Math.round(18 * scale), 1.44);
      const padCard = Math.round(44 * scale);
      const cardH = padCard * 2 + qFit.height + Math.round(24 * scale) + noteFit.height;
      const cardY = topSafeY + Math.max(Math.round(24 * scale), Math.round((bottomSafeY - topSafeY - cardH) / 2));

      return [
        ...chromeEls,
        makeShape({
          type: 'rect',
          name: 'Quote Surface Card',
          x: padX,
          y: cardY,
          width: contentW,
          height: cardH,
          fill: surfaceBg,
          stroke: borderCol,
          strokeWidth: 1.25,
          borderRadius: spec.cardRadius,
          zIndex: 6,
        }),
        makeText({
          type: 'heading',
          name: 'Quote Headline',
          role: 'headline',
          text: `“${headline}”`,
          x: qX,
          y: cardY + padCard,
          width: qW,
          height: qFit.height,
          fontFamily: headingFont,
          fontSize: qFit.fontSize,
          fontWeight: 600,
          italic: true,
          textAlign: 'center',
          lineHeight: 1.24,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Quote Attribution',
          role: 'body',
          text: noteText,
          x: qX,
          y: cardY + padCard + qFit.height + Math.round(24 * scale),
          width: qW,
          height: noteFit.height,
          fontFamily: bodyFont,
          fontSize: noteFit.fontSize,
          fontWeight: 600,
          textAlign: 'center',
          lineHeight: 1.44,
          color: readableAccent,
          zIndex: 12,
        }),
      ];
    }

    case 'numbered-list': {
      // Strictly aligned bullets with proportional card spacing
      const points = extractListPoints(body);
      const badgeSize = Math.round(38 * scale);
      const cardPadX = Math.round(24 * scale);
      const cardPadY = Math.round(16 * scale);
      const rowGap = Math.round(14 * scale);
      const itemTextW = contentW - cardPadX * 2 - badgeSize - Math.round(16 * scale);

      const ey = pushEyebrow(supporting || `KEY POINTS`, 0);
      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.16), Math.round(44 * scale), Math.round(30 * scale), 1.12, 0, spec.headlineTransform === 'uppercase');
      const availForRows = Math.max(Math.round(240 * scale), bottomSafeY - topSafeY - ey.nextY - headFit.height - Math.round(56 * scale));
      const maxTextPerRow = Math.max(Math.round(44 * scale), Math.floor(availForRows / points.length) - cardPadY * 2 - rowGap);

      const rowFits = points.map((pt) =>
        fitTextBlock(pt, itemTextW, maxTextPerRow, Math.round(23 * scale), Math.round(18 * scale), 1.38)
      );
      const rowHeights = rowFits.map((f) => Math.max(badgeSize, f.height) + cardPadY * 2);
      const totalListH = rowHeights.reduce((acc, h) => acc + h + rowGap, -rowGap);
      const totalH = ey.nextY + headFit.height + Math.round(24 * scale) + totalListH;

      const startY = topSafeY + Math.max(Math.round(16 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));
      const actualEy = pushEyebrow(supporting || `KEY POINTS`, startY);

      const els: SlideElement[] = [
        ...chromeEls,
        ...actualEy.els,
        makeText({
          type: 'heading',
          name: 'List Section Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: actualEy.nextY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: spec.headlineWeight,
          textTransform: spec.headlineTransform,
          textAlign: spec.align,
          lineHeight: 1.12,
          color: textMain,
          zIndex: 12,
        }),
      ];

      let curY = actualEy.nextY + headFit.height + Math.round(24 * scale);
      points.forEach((pt, idx) => {
        const fit = rowFits[idx];
        const cardH = rowHeights[idx];
        const badgeX = padX + cardPadX;
        const textX = badgeX + badgeSize + Math.round(16 * scale);

        els.push(
          makeShape({
            type: 'rect',
            name: `List Card ${idx + 1}`,
            x: padX,
            y: curY,
            width: contentW,
            height: cardH,
            fill: surfaceBg,
            stroke: borderCol,
            strokeWidth: 1,
            borderRadius: Math.min(spec.cardRadius, 14),
            zIndex: 6,
          }),
          makeShape({
            type: themeKey === 'cobalt-blueprint' || themeKey === 'midnight-neon' ? 'rect' : 'circle',
            name: `List Badge ${idx + 1}`,
            x: badgeX,
            y: curY + Math.round((cardH - badgeSize) / 2),
            width: badgeSize,
            height: badgeSize,
            fill: pillFill,
            borderRadius: themeKey === 'cobalt-blueprint' || themeKey === 'midnight-neon' ? 8 : 999,
            zIndex: 8,
          }),
          makeText({
            type: 'text',
            name: `List Digit ${idx + 1}`,
            role: 'badge',
            text: String(idx + 1).padStart(2, '0'),
            x: badgeX,
            y: curY + Math.round((cardH - Math.round(24 * scale)) / 2),
            width: badgeSize,
            height: Math.round(24 * scale),
            fontFamily: bodyFont,
            fontSize: Math.round(16 * scale),
            fontWeight: 700,
            textAlign: 'center',
            color: pillText,
            zIndex: 12,
          }),
          makeText({
            type: 'paragraph',
            name: `List Item ${idx + 1}`,
            role: 'body',
            text: pt,
            x: textX,
            y: curY + Math.round((cardH - fit.height) / 2),
            width: itemTextW,
            height: fit.height,
            fontFamily: bodyFont,
            fontSize: fit.fontSize,
            fontWeight: 500,
            lineHeight: 1.38,
            color: textMain,
            zIndex: 12,
          })
        );
        curY += cardH + rowGap;
      });

      return els;
    }

    case 'comparison': {
      const [leftPart, rightPart] = splitComparisonParts(body);
      const ey = pushEyebrow(supporting || 'COMPARISON', 0);
      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.16), Math.round(44 * scale), Math.round(30 * scale), 1.12, 0, spec.headlineTransform === 'uppercase');
      const gap = Math.round(20 * scale);
      const cardPad = Math.round(28 * scale);
      const cardInnerW = contentW - cardPad * 2;
      const topFit = fitTextBlock(leftPart, cardInnerW, Math.round(height * 0.16), Math.round(24 * scale), Math.round(18 * scale), 1.42);
      const botFit = fitTextBlock(rightPart, cardInnerW, Math.round(height * 0.16), Math.round(24 * scale), Math.round(18 * scale), 1.42);
      const card1H = cardPad * 2 + Math.round(26 * scale) + topFit.height;
      const card2H = cardPad * 2 + Math.round(26 * scale) + botFit.height;
      const totalH = ey.nextY + headFit.height + Math.round(22 * scale) + card1H + gap + card2H;
      const startY = topSafeY + Math.max(Math.round(16 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));
      const actualEy = pushEyebrow(supporting || 'COMPARISON', startY);
      const c1Y = actualEy.nextY + headFit.height + Math.round(22 * scale);
      const c2Y = c1Y + card1H + gap;

      return [
        ...chromeEls,
        ...actualEy.els,
        makeText({
          type: 'heading',
          name: 'Comparison Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: actualEy.nextY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: spec.headlineWeight,
          textTransform: spec.headlineTransform,
          textAlign: spec.align,
          lineHeight: 1.12,
          color: textMain,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Comparison Card A',
          x: padX,
          y: c1Y,
          width: contentW,
          height: card1H,
          fill: surfaceBg,
          stroke: borderCol,
          strokeWidth: 1,
          borderRadius: spec.cardRadius,
          zIndex: 6,
        }),
        makeText({
          type: 'text',
          name: 'Comparison Label A',
          role: 'kicker',
          text: 'COMMON APPROACH',
          x: padX + cardPad,
          y: c1Y + Math.round(20 * scale),
          width: cardInnerW,
          height: Math.round(26 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(18 * scale),
          fontWeight: 700,
          letterSpacing: 60,
          color: textSub,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Comparison Body A',
          role: 'body',
          text: leftPart,
          x: padX + cardPad,
          y: c1Y + Math.round(52 * scale),
          width: cardInnerW,
          height: topFit.height,
          fontFamily: bodyFont,
          fontSize: topFit.fontSize,
          lineHeight: 1.42,
          color: textSub,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Comparison Card B',
          x: padX,
          y: c2Y,
          width: contentW,
          height: card2H,
          fill: surfaceBg,
          stroke: readableAccent,
          strokeWidth: 2,
          borderRadius: spec.cardRadius,
          zIndex: 6,
        }),
        makeText({
          type: 'text',
          name: 'Comparison Label B',
          role: 'kicker',
          text: 'RECOMMENDED SHIFT',
          x: padX + cardPad,
          y: c2Y + Math.round(20 * scale),
          width: cardInnerW,
          height: Math.round(26 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(18 * scale),
          fontWeight: 700,
          letterSpacing: 60,
          color: readableAccent,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Comparison Body B',
          role: 'body',
          text: rightPart,
          x: padX + cardPad,
          y: c2Y + Math.round(52 * scale),
          width: cardInnerW,
          height: botFit.height,
          fontFamily: bodyFont,
          fontSize: botFit.fontSize,
          fontWeight: 600,
          lineHeight: 1.42,
          color: textMain,
          zIndex: 12,
        }),
      ];
    }

    case 'statistics': {
      const metricMatch = headline.match(/(\d+(?:[.,]\d+)?%|\d+\s*[xX+]|\d{2,})/);
      const heroStat = metricMatch?.[1] || `${totalSlides}×`;
      const statFit = fitTextBlock(heroStat, contentW, Math.round(height * 0.16), Math.round(86 * scale), Math.round(54 * scale), 1.0);
      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.18), Math.round(42 * scale), Math.round(28 * scale), 1.15, 0, spec.headlineTransform === 'uppercase');
      const bodyCopy = body || 'Clear visual contrast turns data into memorable conviction.';
      const bodyFit = fitTextBlock(bodyCopy, contentW - Math.round(64 * scale), Math.round(height * 0.2), Math.round(25 * scale), Math.round(19 * scale), 1.45);
      const cardH = Math.round(64 * scale) + statFit.height + headFit.height + bodyFit.height + Math.round(56 * scale);
      const cardY = topSafeY + Math.max(Math.round(20 * scale), Math.round((bottomSafeY - topSafeY - cardH) / 2));

      return [
        ...chromeEls,
        makeShape({
          type: 'rect',
          name: 'Statistics Spotlight Card',
          x: padX,
          y: cardY,
          width: contentW,
          height: cardH,
          fill: surfaceBg,
          stroke: borderCol,
          strokeWidth: 1.5,
          borderRadius: spec.cardRadius,
          zIndex: 6,
        }),
        makeText({
          type: 'heading',
          name: 'Statistics Big Number',
          role: 'kicker',
          text: heroStat,
          x: padX + Math.round(32 * scale),
          y: cardY + Math.round(36 * scale),
          width: contentW - Math.round(64 * scale),
          height: statFit.height,
          fontFamily: headingFont,
          fontSize: statFit.fontSize,
          fontWeight: 800,
          textAlign: spec.align,
          color: readableAccent,
          zIndex: 12,
        }),
        makeText({
          type: 'heading',
          name: 'Statistics Headline',
          role: 'headline',
          text: headline,
          x: padX + Math.round(32 * scale),
          y: cardY + Math.round(48 * scale) + statFit.height,
          width: contentW - Math.round(64 * scale),
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: spec.headlineWeight,
          textTransform: spec.headlineTransform,
          textAlign: spec.align,
          lineHeight: 1.15,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Statistics Body',
          role: 'body',
          text: bodyCopy,
          x: padX + Math.round(32 * scale),
          y: cardY + Math.round(68 * scale) + statFit.height + headFit.height,
          width: contentW - Math.round(64 * scale),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          textAlign: spec.align,
          lineHeight: 1.45,
          color: textSub,
          zIndex: 12,
        }),
      ];
    }

    case 'cta-closing': {
      const headW = Math.round(contentW * 0.9);
      const headX = Math.round((width - headW) / 2);
      const headFit = fitTextBlock(headline, headW, Math.round(height * 0.25), Math.round(52 * scale), Math.round(32 * scale), 1.14, 0, spec.headlineTransform === 'uppercase');
      const bodyCopy = body || 'Save this framework and share it with your team.';
      const bodyFit = fitTextBlock(bodyCopy, Math.round(contentW * 0.82), Math.round(height * 0.2), Math.round(25 * scale), Math.round(19 * scale), 1.44);
      const ctaText = supporting || 'Save & Share';
      const ctaW = Math.min(contentW, Math.max(Math.round(260 * scale), Math.round(ctaText.length * 14 * scale + 76 * scale)));
      const ctaFit = fitTextBlock(ctaText, ctaW - Math.round(36 * scale), Math.round(80 * scale), Math.round(21 * scale), Math.round(17 * scale), 1.3);
      const ctaH = Math.max(Math.round(54 * scale), ctaFit.height + Math.round(24 * scale));

      const totalH = headFit.height + Math.round(22 * scale) + bodyFit.height + Math.round(34 * scale) + ctaH;
      const startY = topSafeY + Math.max(Math.round(24 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));
      const ctaY = startY + headFit.height + Math.round(22 * scale) + bodyFit.height + Math.round(34 * scale);
      const ctaX = Math.round((width - ctaW) / 2);

      return [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'CTA Headline',
          role: 'headline',
          text: headline,
          x: headX,
          y: startY,
          width: headW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: spec.headlineWeight,
          textTransform: spec.headlineTransform,
          textAlign: 'center',
          lineHeight: 1.14,
          color: textMain,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'CTA Body Copy',
          role: 'body',
          text: bodyCopy,
          x: Math.round((width - Math.round(contentW * 0.82)) / 2),
          y: startY + headFit.height + Math.round(22 * scale),
          width: Math.round(contentW * 0.82),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          textAlign: 'center',
          lineHeight: 1.44,
          color: textSub,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'CTA Action Button',
          x: ctaX,
          y: ctaY,
          width: ctaW,
          height: ctaH,
          fill: pillFill,
          borderRadius: Math.min(spec.cardRadius, 14),
          zIndex: 8,
        }),
        makeText({
          type: 'text',
          name: 'CTA Button Label',
          role: 'supporting',
          text: ctaText,
          x: ctaX + Math.round(18 * scale),
          y: ctaY + Math.round((ctaH - ctaFit.height) / 2),
          width: ctaW - Math.round(36 * scale),
          height: ctaFit.height,
          fontFamily: bodyFont,
          fontSize: ctaFit.fontSize,
          fontWeight: 700,
          textAlign: 'center',
          lineHeight: 1.3,
          color: pillText,
          zIndex: 12,
        }),
      ];
    }

    case 'editorial-content':
    default: {
      const cardPad = Math.round(34 * scale);
      const innerW = contentW - cardPad * 2;
      const ey = pushEyebrow(supporting || `SLIDE ${slideTwoDigit}`, 0);
      const headFit = fitTextBlock(headline, contentW, Math.round(height * 0.22), Math.round(46 * scale), Math.round(30 * scale), 1.14, 0, spec.headlineTransform === 'uppercase');
      const { formatted: bodyCopy, isListLike } = formatInlineListBreaks(
        body || 'Keep one central insight cleanly framed with balanced breathing room.'
      );
      const bodyFit = fitTextBlock(bodyCopy, innerW, Math.round(height * 0.34), Math.round(25 * scale), Math.round(19 * scale), 1.48);
      const cardH = cardPad * 2 + bodyFit.height;

      const totalH = ey.nextY + headFit.height + Math.round(24 * scale) + cardH;
      const startY = topSafeY + Math.max(Math.round(18 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));
      const actualEy = pushEyebrow(supporting || `SLIDE ${slideTwoDigit}`, startY);
      const cardY = actualEy.nextY + headFit.height + Math.round(24 * scale);

      return [
        ...chromeEls,
        ...actualEy.els,
        makeText({
          type: 'heading',
          name: 'Editorial Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: actualEy.nextY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: spec.headlineWeight,
          textTransform: spec.headlineTransform,
          textAlign: spec.align,
          lineHeight: 1.14,
          color: textMain,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Editorial Content Card',
          x: padX,
          y: cardY,
          width: contentW,
          height: cardH,
          fill: surfaceBg,
          stroke: borderCol,
          strokeWidth: 1,
          borderRadius: spec.cardRadius,
          zIndex: 6,
        }),
        makeText({
          type: 'paragraph',
          name: 'Editorial Body Copy',
          role: 'body',
          text: bodyCopy,
          x: padX + cardPad,
          y: cardY + cardPad,
          width: innerW,
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          textAlign: isListLike ? 'left' : spec.align,
          lineHeight: 1.48,
          color: textSub,
          zIndex: 12,
        }),
      ];
    }
  }
}

function buildMinimalisManropeSlide(meta: ResolvedSlideMeta): SlideElement[] {
  const {
    layout,
    width,
    height,
    scale,
    padX,
    contentW,
    bg,
    textMain,
    textSub,
    accent,
    headingFont,
    bodyFont,
    slideIndex,
    totalSlides,
    headline,
    body,
    supporting,
    author,
    existingImage,
  } = meta;

  if (layout === 'full-image' && existingImage) {
    return renderFullBleedManualPhotoSlide(meta);
  }

  const isAccent = bg.toUpperCase() === '#2B4EFF' || (layout === 'cta-closing' && isDarkColor(bg));
  const isDark = isDarkColor(bg) && !isAccent;
  const ink = isAccent ? '#FFFFFF' : isDark ? '#F7F7F5' : textMain || '#202020';
  const mute = isAccent ? 'rgba(255,255,255,0.78)' : isDark ? '#A5A5A0' : textSub || '#85857F';
  const lineCol = isAccent ? 'rgba(255,255,255,0.35)' : isDark ? '#444444' : '#DCDCD7';
  const progCol = isAccent ? '#FFFFFF' : isDark ? '#F7F7F5' : accent || '#2B4EFF';

  const topLogo = buildSyncedTopLogoElement(meta);
  const topY = Math.round(52 * scale);
  const topSafeY = Math.max(Math.round(112 * scale), topLogo.reservedTopY);
  const progH = Math.max(6, Math.round(10 * scale));
  const footerY = height - progH - Math.round(56 * scale);
  const bottomSafeY = footerY - Math.round(28 * scale);

  const ratio = Math.min(1, Math.max(0.05, (slideIndex + 1) / Math.max(totalSlides, 1)));
  const counterText = `${slideIndex + 1}/${Math.max(totalSlides, 1)}`;
  const handleText = `@${author.handle}`;

  const footer = buildSyncedFooterBrandingElements({
    meta,
    defaultText: meta.projectTitle || handleText,
    footerY,
    textColor: mute,
    fontSize: Math.round(17 * scale),
    fontWeight: 500,
    lineHeight: 1.25,
    secondaryWidth: Math.round(160 * scale),
    maxWidthLeftRight: 0.62,
  });

  const chromeEls: SlideElement[] = [];
  if (topLogo.element) chromeEls.push(topLogo.element);

  if (!topLogo.element || topLogo.placement !== 'top-left') {
    chromeEls.push(
      makeText({
        type: 'text',
        name: 'Top Handle Bar',
        role: 'badge',
        text: handleText,
        x: padX,
        y: topY,
        width: Math.round(contentW * 0.6),
        height: Math.round(32 * scale),
        fontFamily: bodyFont,
        fontSize: Math.round(22 * scale),
        fontWeight: 400,
        color: mute,
        zIndex: 25,
      })
    );
  }

  chromeEls.push(
    makeText({
      type: 'text',
      name: 'Top Counter Bar',
      role: 'badge',
      text: counterText,
      x: width - padX - Math.round(160 * scale),
      y: topY,
      width: Math.round(160 * scale),
      height: Math.round(32 * scale),
      fontFamily: bodyFont,
      fontSize: Math.round(22 * scale),
      fontWeight: 400,
      textAlign: 'right',
      color: mute,
      zIndex: 25,
    }),
    ...footer.elements,
    makeShape({
      type: 'rect',
      name: 'Bottom Progress Track',
      role: 'decor',
      x: 0,
      y: height - progH,
      width: Math.round(width * ratio),
      height: progH,
      fill: progCol,
      zIndex: 28,
    })
  );

  if (layout === 'image-text' && existingImage) {
    return renderManualPhotoSplitSlide(meta, chromeEls, topSafeY, bottomSafeY);
  }

  switch (layout) {
    case 'editorial-cover':
    case 'full-image': {
      const headFit = fitTextBlock(
        headline,
        contentW,
        Math.round(height * 0.42),
        Math.round(92 * scale),
        Math.round(48 * scale),
        1.04,
        -35
      );
      const leadCopy = body || supporting || 'Satu kalimat yang menjelaskan apa yang akan dipelajari pembaca.';
      const bodyFit = fitTextBlock(
        leadCopy,
        Math.round(contentW * 0.92),
        Math.round(height * 0.2),
        Math.round(29 * scale),
        Math.round(20 * scale),
        1.52
      );
      const cueLabel = supporting && supporting.length <= 18 ? supporting : 'Geser';
      const cueY = footerY - Math.round(48 * scale);

      const blockH = headFit.height + Math.round(28 * scale) + bodyFit.height;
      const startY = topSafeY + Math.max(Math.round(28 * scale), Math.round((cueY - topSafeY - blockH) * 0.62));

      return [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Manrope Cover Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          letterSpacing: -35,
          lineHeight: 1.04,
          color: ink,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Manrope Cover Lead',
          role: 'body',
          text: leadCopy,
          x: padX,
          y: startY + headFit.height + Math.round(28 * scale),
          width: Math.round(contentW * 0.92),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          fontWeight: 400,
          lineHeight: 1.52,
          color: ink,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Footer Swipe Rule',
          role: 'decor',
          x: padX,
          y: cueY + Math.round(14 * scale),
          width: Math.round(86 * scale),
          height: 1.5,
          fill: mute,
          zIndex: 20,
        }),
        makeText({
          type: 'text',
          name: 'Footer Swipe Cue',
          role: 'badge',
          text: cueLabel,
          x: padX + Math.round(102 * scale),
          y: cueY,
          width: Math.round(240 * scale),
          height: Math.round(28 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(20 * scale),
          fontWeight: 500,
          color: mute,
          zIndex: 22,
        }),
      ];
    }

    case 'big-typography': {
      const kickerFit = supporting
        ? fitTextBlock(
            supporting,
            contentW,
            Math.round(height * 0.08),
            Math.round(20 * scale),
            Math.round(15 * scale),
            1.25,
            110,
            true
          )
        : null;
      const kickerGap = kickerFit ? Math.round(16 * scale) : 0;
      const headMaxH = Math.round(height * (body ? 0.36 : 0.52));
      const headFit = fitTextBlock(
        headline,
        contentW,
        headMaxH,
        Math.round(body ? 64 * scale : 76 * scale),
        Math.round(38 * scale),
        1.06,
        -30
      );
      const bodyFit = body
        ? fitTextBlock(
            body,
            contentW,
            Math.round(height * 0.24),
            Math.round(27 * scale),
            Math.round(20 * scale),
            1.48
          )
        : null;
      const bodyGap = bodyFit ? Math.round(26 * scale) : 0;

      const totalH =
        (kickerFit ? kickerFit.height + kickerGap : 0) +
        headFit.height +
        (bodyFit ? bodyGap + bodyFit.height : 0);
      const startY =
        topSafeY + Math.max(Math.round(20 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      const els: SlideElement[] = [...chromeEls];
      let cursorY = startY;

      if (kickerFit && supporting) {
        els.push(
          makeText({
            type: 'text',
            name: 'Manrope Highlight Kicker',
            role: 'kicker',
            text: supporting,
            x: padX,
            y: cursorY,
            width: contentW,
            height: kickerFit.height,
            fontFamily: bodyFont,
            fontSize: kickerFit.fontSize,
            fontWeight: 700,
            letterSpacing: 110,
            lineHeight: 1.25,
            textTransform: 'uppercase',
            color: progCol,
            zIndex: 12,
          })
        );
        cursorY += kickerFit.height + kickerGap;
      }

      els.push(
        makeText({
          type: 'heading',
          name: 'Manrope Display Statement',
          role: 'headline',
          text: headline,
          x: padX,
          y: cursorY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          letterSpacing: -30,
          lineHeight: 1.06,
          color: ink,
          zIndex: 12,
        })
      );
      cursorY += headFit.height + bodyGap;

      if (bodyFit && body) {
        els.push(
          makeText({
            type: 'paragraph',
            name: 'Manrope Display Body',
            role: 'body',
            text: body,
            x: padX,
            y: cursorY,
            width: contentW,
            height: bodyFit.height,
            fontFamily: bodyFont,
            fontSize: bodyFit.fontSize,
            fontWeight: 400,
            lineHeight: 1.48,
            color: mute,
            zIndex: 12,
          })
        );
      }

      return els;
    }

    case 'quote': {
      const qFit = fitTextBlock(
        headline,
        contentW,
        Math.round(height * 0.44),
        Math.round(58 * scale),
        Math.round(34 * scale),
        1.22,
        -20
      );
      const sourceText = body || supporting || author.displayName;
      const sourceFit = fitTextBlock(
        sourceText,
        contentW,
        Math.round(height * 0.12),
        Math.round(24 * scale),
        Math.round(18 * scale),
        1.4
      );
      const totalH = qFit.height + Math.round(36 * scale) + sourceFit.height;
      const startY = topSafeY + Math.max(Math.round(24 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      return [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Manrope Light Quote',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY,
          width: contentW,
          height: qFit.height,
          fontFamily: headingFont,
          fontSize: qFit.fontSize,
          fontWeight: 300,
          letterSpacing: -20,
          lineHeight: 1.22,
          color: ink,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Manrope Quote Source',
          role: 'body',
          text: sourceText,
          x: padX,
          y: startY + qFit.height + Math.round(36 * scale),
          width: contentW,
          height: sourceFit.height,
          fontFamily: bodyFont,
          fontSize: sourceFit.fontSize,
          fontWeight: 400,
          color: mute,
          zIndex: 12,
        }),
      ];
    }

    case 'statistics': {
      const metricMatch = headline.match(/(\d+(?:[.,]\d+)?%|\d+\s*[xX+]|\d{2,})/);
      const heroStat = metricMatch?.[1] || `${totalSlides}×`;
      const statH = Math.round(220 * scale);
      const comment = body || headline;
      const bodyFit = fitTextBlock(
        comment,
        Math.round(contentW * 0.9),
        Math.round(height * 0.24),
        Math.round(30 * scale),
        Math.round(21 * scale),
        1.52
      );
      const totalH = statH + Math.round(34 * scale) + bodyFit.height;
      const startY = topSafeY + Math.max(Math.round(20 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      return [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Manrope Hero Stat',
          role: 'headline',
          text: heroStat,
          x: padX,
          y: startY,
          width: contentW,
          height: statH,
          fontFamily: headingFont,
          fontSize: Math.round(190 * scale),
          fontWeight: 800,
          letterSpacing: -60,
          lineHeight: 0.92,
          color: ink,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Manrope Stat Explanation',
          role: 'body',
          text: comment,
          x: padX,
          y: startY + statH + Math.round(34 * scale),
          width: Math.round(contentW * 0.9),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          fontWeight: 400,
          lineHeight: 1.52,
          color: ink,
          zIndex: 12,
        }),
      ];
    }

    case 'comparison': {
      const [leftPart, rightPart] = splitComparisonParts(body);
      const headFit = fitTextBlock(
        headline,
        contentW,
        Math.round(height * 0.16),
        Math.round(52 * scale),
        Math.round(32 * scale),
        1.1,
        -25
      );
      const colGap = Math.round(32 * scale);
      const colW = Math.round((contentW - colGap) / 2);
      const leftFit = fitTextBlock(leftPart, colW, Math.round(height * 0.34), Math.round(26 * scale), Math.round(18 * scale), 1.5);
      const rightFit = fitTextBlock(rightPart, colW, Math.round(height * 0.34), Math.round(26 * scale), Math.round(18 * scale), 1.5);
      const colsH = Math.round(48 * scale) + Math.max(leftFit.height, rightFit.height) + Math.round(24 * scale);

      const totalH = headFit.height + Math.round(38 * scale) + colsH;
      const startY = topSafeY + Math.max(Math.round(20 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));
      const gridY = startY + headFit.height + Math.round(38 * scale);

      return [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Manrope Compare Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          letterSpacing: -25,
          lineHeight: 1.1,
          color: ink,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Compare Top Rule',
          x: padX,
          y: gridY,
          width: contentW,
          height: 1.5,
          fill: lineCol,
          zIndex: 8,
        }),
        makeShape({
          type: 'rect',
          name: 'Compare Center Divider',
          x: padX + colW + Math.round(colGap / 2),
          y: gridY,
          width: 1.5,
          height: colsH,
          fill: lineCol,
          zIndex: 8,
        }),
        makeText({
          type: 'text',
          name: 'Compare Left Label',
          role: 'kicker',
          text: 'Sebelum',
          x: padX,
          y: gridY + Math.round(26 * scale),
          width: colW,
          height: Math.round(28 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(22 * scale),
          fontWeight: 600,
          color: mute,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Compare Left Body',
          role: 'body',
          text: leftPart,
          x: padX,
          y: gridY + Math.round(68 * scale),
          width: colW,
          height: leftFit.height,
          fontFamily: bodyFont,
          fontSize: leftFit.fontSize,
          lineHeight: 1.5,
          color: ink,
          zIndex: 12,
        }),
        makeText({
          type: 'text',
          name: 'Compare Right Label',
          role: 'kicker',
          text: 'Sesudah',
          x: padX + colW + colGap,
          y: gridY + Math.round(26 * scale),
          width: colW,
          height: Math.round(28 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(22 * scale),
          fontWeight: 600,
          color: mute,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Compare Right Body',
          role: 'body',
          text: rightPart,
          x: padX + colW + colGap,
          y: gridY + Math.round(68 * scale),
          width: colW,
          height: rightFit.height,
          fontFamily: bodyFont,
          fontSize: rightFit.fontSize,
          lineHeight: 1.5,
          color: ink,
          zIndex: 12,
        }),
      ];
    }

    case 'numbered-list': {
      const points = extractListPoints(body);
      const headFit = fitTextBlock(
        headline,
        contentW,
        Math.round(height * 0.16),
        Math.round(52 * scale),
        Math.round(32 * scale),
        1.1,
        -25
      );
      const numColW = Math.round(64 * scale);
      const itemW = contentW - numColW;
      const rowPadY = Math.round(22 * scale);
      const maxRowTextH = Math.max(Math.round(48 * scale), Math.round((height * 0.48) / points.length));
      const rowFits = points.map((pt) =>
        fitTextBlock(pt, itemW, maxRowTextH, Math.round(28 * scale), Math.round(19 * scale), 1.32)
      );
      const rowHeights = rowFits.map((f) => Math.max(Math.round(40 * scale), f.height) + rowPadY * 2);
      const listH = rowHeights.reduce((a, b) => a + b, 0);

      const totalH = headFit.height + Math.round(32 * scale) + listH;
      const startY = topSafeY + Math.max(Math.round(16 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));
      let curY = startY + headFit.height + Math.round(32 * scale);

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Manrope List Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          letterSpacing: -25,
          lineHeight: 1.1,
          color: ink,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'List Top Border',
          x: padX,
          y: curY,
          width: contentW,
          height: 1.5,
          fill: lineCol,
          zIndex: 8,
        }),
      ];

      points.forEach((pt, idx) => {
        const fit = rowFits[idx];
        const rowH = rowHeights[idx];
        els.push(
          makeText({
            type: 'text',
            name: `Manrope Step Index ${idx + 1}`,
            role: 'badge',
            text: String(idx + 1),
            x: padX,
            y: curY + rowPadY,
            width: numColW,
            height: Math.round(32 * scale),
            fontFamily: bodyFont,
            fontSize: Math.round(24 * scale),
            fontWeight: 600,
            color: mute,
            zIndex: 12,
          }),
          makeText({
            type: 'paragraph',
            name: `List Item ${idx + 1}`,
            role: 'body',
            text: pt,
            x: padX + numColW,
            y: curY + rowPadY,
            width: itemW,
            height: fit.height,
            fontFamily: bodyFont,
            fontSize: fit.fontSize,
            fontWeight: 600,
            letterSpacing: -15,
            lineHeight: 1.32,
            color: ink,
            zIndex: 12,
          }),
          makeShape({
            type: 'rect',
            name: `List Row Divider ${idx + 1}`,
            x: padX,
            y: curY + rowH,
            width: contentW,
            height: 1.5,
            fill: lineCol,
            zIndex: 8,
          })
        );
        curY += rowH;
      });

      return els;
    }

    case 'cta-closing': {
      const headFit = fitTextBlock(
        headline,
        contentW,
        Math.round(height * 0.36),
        Math.round(84 * scale),
        Math.round(44 * scale),
        1.04,
        -35
      );
      const ctaBody = body || 'Beri tahu pembaca apa yang harus dilakukan selanjutnya.';
      const bodyFit = fitTextBlock(
        ctaBody,
        Math.round(contentW * 0.9),
        Math.round(height * 0.2),
        Math.round(29 * scale),
        Math.round(20 * scale),
        1.52
      );
      const pillLabel = supporting || `Ikuti ${handleText}`;
      const pillW = Math.min(contentW, Math.max(Math.round(250 * scale), Math.round(pillLabel.length * 16 * scale + 88 * scale)));
      const pillH = Math.round(64 * scale);

      const totalH = headFit.height + Math.round(26 * scale) + bodyFit.height + Math.round(44 * scale) + pillH;
      const startY = topSafeY + Math.max(Math.round(24 * scale), Math.round((bottomSafeY - topSafeY - totalH) * 0.65));
      const pillY = startY + headFit.height + Math.round(26 * scale) + bodyFit.height + Math.round(44 * scale);

      return [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Manrope CTA Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          letterSpacing: -35,
          lineHeight: 1.04,
          color: ink,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Manrope CTA Body',
          role: 'body',
          text: ctaBody,
          x: padX,
          y: startY + headFit.height + Math.round(26 * scale),
          width: Math.round(contentW * 0.9),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          fontWeight: 400,
          lineHeight: 1.52,
          color: ink,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Manrope CTA Pill',
          x: padX,
          y: pillY,
          width: pillW,
          height: pillH,
          fill: isAccent ? '#FFFFFF' : accent || '#2B4EFF',
          borderRadius: 999,
          zIndex: 8,
        }),
        makeText({
          type: 'text',
          name: 'Manrope CTA Label',
          role: 'supporting',
          text: pillLabel,
          x: padX + Math.round(24 * scale),
          y: pillY + Math.round((pillH - Math.round(30 * scale)) / 2),
          width: pillW - Math.round(48 * scale),
          height: Math.round(30 * scale),
          fontFamily: bodyFont,
          fontSize: Math.round(24 * scale),
          fontWeight: 600,
          textAlign: 'center',
          color: isAccent ? '#2B4EFF' : '#FFFFFF',
          zIndex: 12,
        }),
      ];
    }

    case 'editorial-content':
    default: {
      const kicker = supporting || 'Konteks';
      const headFit = fitTextBlock(
        headline,
        contentW,
        Math.round(height * 0.28),
        Math.round(54 * scale),
        Math.round(32 * scale),
        1.1,
        -25
      );
      const { formatted: copy } = formatInlineListBreaks(
        body || 'Jelaskan poin ini dalam dua sampai tiga kalimat yang sederhana dan langsung ke inti.'
      );
      const bodyFit = fitTextBlock(
        copy,
        Math.round(contentW * 0.92),
        Math.round(height * 0.34),
        Math.round(29 * scale),
        Math.round(20 * scale),
        1.55
      );
      const kickerH = Math.round(28 * scale);
      const totalH = kickerH + Math.round(18 * scale) + headFit.height + Math.round(24 * scale) + bodyFit.height;
      const startY = topSafeY + Math.max(Math.round(20 * scale), Math.round((bottomSafeY - topSafeY - totalH) / 2));

      return [
        ...chromeEls,
        makeText({
          type: 'text',
          name: 'Manrope Section Kicker',
          role: 'kicker',
          text: kicker,
          x: padX,
          y: startY,
          width: contentW,
          height: kickerH,
          fontFamily: bodyFont,
          fontSize: Math.round(22 * scale),
          fontWeight: 600,
          color: mute,
          zIndex: 12,
        }),
        makeText({
          type: 'heading',
          name: 'Manrope Content Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: startY + kickerH + Math.round(18 * scale),
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          letterSpacing: -25,
          lineHeight: 1.1,
          color: ink,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Manrope Content Body',
          role: 'body',
          text: copy,
          x: padX,
          y: startY + kickerH + Math.round(18 * scale) + headFit.height + Math.round(24 * scale),
          width: Math.round(contentW * 0.92),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          fontWeight: 400,
          lineHeight: 1.55,
          color: ink,
          zIndex: 12,
        }),
      ];
    }
  }
}

function buildSoftCardEditorialSlide(meta: ResolvedSlideMeta): SlideElement[] {
  const {
    layout,
    width,
    height,
    scale,
    padX,
    contentW,
    headingFont,
    bodyFont,
    slideIndex,
    totalSlides,
    headline,
    body,
    supporting,
    author,
    projectTitle,
    existingImage,
  } = meta;

  // Distinct Lavender-Plum Editorial Card Palette
  const ink = '#181626';
  const mute = '#524E66';
  const accent = '#5B3FD3';
  const cardBg = '#FFFFFF';
  const cardBorder = '#E3DDF5';
  const softTint = '#EAE5FA';
  const softLightOnAccent = '#EAE5FA';
  const sparkleCol = '#C5B8F2';
  const ruleCol = '#D8D1EE';

  const topLogo = buildSyncedTopLogoElement(meta);
  const topY = Math.round(52 * scale);
  const topSafeY = Math.max(Math.round(112 * scale), topLogo.reservedTopY);
  const footerY = height - Math.round(86 * scale);
  const bottomSafeY = footerY - Math.round(30 * scale);
  const availH = Math.max(Math.round(420 * scale), bottomSafeY - topSafeY);

  // Anonymized dynamic hashtag derived strictly from projectTitle
  const cleanedTagWords = (projectTitle || 'Catatan Karya')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  const rawTag = `#${cleanedTagWords.join('') || 'CatatanKarya'}`;
  const hashtagText = rawTag.length > 22 ? rawTag.slice(0, 22) : rawTag;

  const counterText = `${String(slideIndex + 1).padStart(2, '0')} / ${String(Math.max(totalSlides, 1)).padStart(2, '0')}`;
  const handleText = `@${author.handle}`;

  const footer = buildSyncedFooterBrandingElements({
    meta,
    defaultText: handleText,
    footerY,
    textColor: accent,
    fontSize: Math.max(18, Math.round(20 * scale)),
    fontWeight: 700,
    lineHeight: 1.25,
    secondaryWidth: Math.round(160 * scale),
    maxWidthLeftRight: 0.58,
  });

  const chromeEls: SlideElement[] = [];
  if (topLogo.element) chromeEls.push(topLogo.element);

  if (!topLogo.element || topLogo.placement !== 'top-left') {
    chromeEls.push(
      makeText({
        type: 'text',
        name: 'Top Header Hashtag',
        role: 'badge',
        text: hashtagText,
        x: padX,
        y: topY,
        width: Math.round(contentW * 0.65),
        height: Math.round(32 * scale),
        fontFamily: bodyFont,
        fontSize: Math.max(18, Math.round(18 * scale)),
        fontWeight: 600,
        letterSpacing: 120,
        color: accent,
        zIndex: 25,
      })
    );
  }

  if (!topLogo.element || topLogo.placement !== 'top-right') {
    chromeEls.push(
      makeText({
        type: 'text',
        name: 'Top Counter',
        role: 'badge',
        text: counterText,
        x: width - padX - Math.round(160 * scale),
        y: topY,
        width: Math.round(160 * scale),
        height: Math.round(32 * scale),
        fontFamily: bodyFont,
        fontSize: Math.max(18, Math.round(18 * scale)),
        fontWeight: 600,
        letterSpacing: 110,
        textAlign: 'right',
        color: mute,
        zIndex: 25,
      })
    );
  }

  chromeEls.push(...footer.elements);

  if (layout !== 'cta-closing' && slideIndex < totalSlides - 1) {
    chromeEls.push(
      makeText({
        type: 'text',
        name: 'Footer Swipe Cue',
        role: 'badge',
        text: 'GESER →',
        x: footer.secondaryX,
        y: footerY,
        width: Math.round(160 * scale),
        height: Math.round(34 * scale),
        fontFamily: bodyFont,
        fontSize: Math.max(18, Math.round(18 * scale)),
        fontWeight: 700,
        letterSpacing: 110,
        textAlign: footer.secondaryTextAlign,
        color: accent,
        zIndex: 25,
      })
    );
  }

  if (layout === 'image-text' && existingImage) {
    return renderManualPhotoSplitSlide(meta, chromeEls, topSafeY, bottomSafeY);
  }

  const cardPadX = Math.round(36 * scale);
  const cardPadY = Math.round(30 * scale);
  const cardInnerW = contentW - cardPadX * 2;

  switch (layout) {
    case 'editorial-cover': {
      // Slide 01 layout: centered white medallion emblem upper-middle, bold multi-line headline + calm lead lower-left
      const leadCopy =
        body || supporting || 'Catatan ringkas yang siap diterapkan hari ini.';
      const headMaxH = Math.round(availH * 0.42);
      const headFit = fitTextBlock(
        headline,
        contentW,
        headMaxH,
        Math.round(78 * scale),
        Math.round(42 * scale),
        1.06,
        -25
      );
      const bodyFit = fitTextBlock(
        leadCopy,
        Math.round(contentW * 0.92),
        Math.round(availH * 0.16),
        Math.round(27 * scale),
        18,
        1.42
      );

      const discSize = Math.min(
        Math.round(340 * scale),
        Math.max(Math.round(210 * scale), availH - headFit.height - bodyFit.height - Math.round(92 * scale))
      );
      const discX = Math.round((width - discSize) / 2);
      const gapDiscHead = Math.round(44 * scale);
      const gapHeadBody = Math.round(20 * scale);
      const groupH = discSize + gapDiscHead + headFit.height + gapHeadBody + bodyFit.height;
      const startY = topSafeY + Math.max(Math.round(12 * scale), Math.round((availH - groupH) / 2));
      const discY = startY;

      // Clean geometric layered emblem inside the white circle disc (zero images)
      const outerBadgeSize = Math.round(discSize * 0.52);
      const outerBadgeX = Math.round((width - outerBadgeSize) / 2);
      const outerBadgeY = discY + Math.round((discSize - outerBadgeSize) / 2);
      const innerStemW = Math.max(8, Math.round(outerBadgeSize * 0.08));
      const innerStemH = Math.round(outerBadgeSize * 0.44);
      const headY = discY + discSize + gapDiscHead;

      return [
        ...chromeEls,
        makeShape({
          type: 'circle',
          name: 'Cover Emblem Disc',
          role: 'decor',
          x: discX,
          y: discY,
          width: discSize,
          height: discSize,
          fill: cardBg,
          stroke: cardBorder,
          strokeWidth: 2,
          zIndex: 6,
        }),
        makeShape({
          type: 'circle',
          name: 'Cover Disc Ground Shadow',
          role: 'decor',
          x: Math.round((width - discSize * 0.56) / 2),
          y: discY + Math.round(discSize * 0.82),
          width: Math.round(discSize * 0.56),
          height: Math.max(8, Math.round(12 * scale)),
          fill: softTint,
          zIndex: 7,
        }),
        makeShape({
          type: 'rect',
          name: 'Cover Geometric Shield',
          role: 'decor',
          x: outerBadgeX,
          y: outerBadgeY,
          width: outerBadgeSize,
          height: outerBadgeSize,
          borderRadius: Math.round(outerBadgeSize * 0.34),
          fill: accent,
          zIndex: 8,
        }),
        makeShape({
          type: 'rect',
          name: 'Cover Inner Accent Stem',
          role: 'decor',
          x: Math.round((width - innerStemW) / 2),
          y: outerBadgeY + Math.round((outerBadgeSize - innerStemH) / 2),
          width: innerStemW,
          height: innerStemH,
          borderRadius: 6,
          fill: '#FFFFFF',
          zIndex: 9,
        }),
        makeShape({
          type: 'circle',
          name: 'Cover Inner Leaf Dot',
          role: 'decor',
          x: Math.round(width / 2 + innerStemW * 0.4),
          y: outerBadgeY + Math.round(outerBadgeSize * 0.24),
          width: Math.round(outerBadgeSize * 0.22),
          height: Math.round(outerBadgeSize * 0.22),
          fill: softTint,
          zIndex: 9,
        }),
        makeShape({
          type: 'circle',
          name: 'Cover Sparkle Top Right',
          role: 'decor',
          x: discX + discSize + Math.round(36 * scale),
          y: discY + Math.round(discSize * 0.16),
          width: Math.round(12 * scale),
          height: Math.round(12 * scale),
          fill: sparkleCol,
          zIndex: 7,
        }),
        makeShape({
          type: 'circle',
          name: 'Cover Sparkle Right Accent',
          role: 'decor',
          x: discX + discSize + Math.round(48 * scale),
          y: discY + Math.round(discSize * 0.44),
          width: Math.round(24 * scale),
          height: Math.round(24 * scale),
          fill: accent,
          zIndex: 7,
        }),
        makeShape({
          type: 'circle',
          name: 'Cover Sparkle Bottom Left',
          role: 'decor',
          x: Math.max(padX, discX - Math.round(64 * scale)),
          y: discY + Math.round(discSize * 0.62),
          width: Math.round(18 * scale),
          height: Math.round(18 * scale),
          fill: sparkleCol,
          zIndex: 7,
        }),
        makeText({
          type: 'heading',
          name: 'Soft Story Cover Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: headY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          letterSpacing: -25,
          lineHeight: 1.06,
          color: ink,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Soft Story Cover Lead',
          role: 'body',
          text: leadCopy,
          x: padX,
          y: headY + headFit.height + gapHeadBody,
          width: Math.round(contentW * 0.92),
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          fontWeight: 400,
          lineHeight: 1.42,
          color: mute,
          zIndex: 12,
        }),
      ];
    }

    case 'editorial-content': {
      // Slide 02 layout: accent eyebrow kicker + bold headline + row of white tag pills + elevated white card + closing takeaway
      const kickerText = supporting || 'Pernah gak sih...';
      const headFit = fitTextBlock(
        headline,
        contentW,
        Math.round(availH * 0.24),
        Math.round(44 * scale),
        Math.round(26 * scale),
        1.14,
        -15
      );
      const pillLabels = ['Fokus', 'Konsisten', 'Terarah'];
      const sentences = (body || 'Mulai dari satu ide inti agar audiens mudah mengikuti pesanmu.')
        .split(/(?<=[.!?])\s+/)
        .filter((s) => s.trim().length > 0);
      const cardTitle = sentences[0] || headline;
      const cardBody = sentences.slice(1).join(' ') || body || 'Susun pesan langkah demi langkah agar pembaca nyaman mengikuti.';

      const cardTitleFit = fitTextBlock(
        cardTitle,
        cardInnerW,
        Math.round(availH * 0.14),
        Math.round(28 * scale),
        Math.round(20 * scale),
        1.28
      );
      const cardBodyFit = fitTextBlock(
        cardBody,
        cardInnerW,
        Math.round(availH * 0.22),
        Math.round(24 * scale),
        18,
        1.48
      );
      const closingLine = 'Satu langkah terukur setiap hari.';
      const closingFit = fitTextBlock(
        closingLine,
        contentW,
        Math.round(52 * scale),
        Math.round(30 * scale),
        Math.round(20 * scale),
        1.25
      );

      const kickerH = Math.round(34 * scale);
      const pillH = Math.round(44 * scale);
      const cardH = cardPadY + cardTitleFit.height + Math.round(12 * scale) + cardBodyFit.height + cardPadY;
      const gaps = Math.round(14 * scale) + Math.round(20 * scale) + Math.round(22 * scale) + Math.round(24 * scale);
      const totalH = kickerH + headFit.height + pillH + cardH + closingFit.height + gaps;
      let cursorY = topSafeY + Math.max(Math.round(12 * scale), Math.round((availH - totalH) / 2));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'text',
          name: 'Story Kicker Lead',
          role: 'kicker',
          text: kickerText,
          x: padX,
          y: cursorY,
          width: contentW,
          height: kickerH,
          fontFamily: bodyFont,
          fontSize: Math.max(18, Math.round(25 * scale)),
          fontWeight: 600,
          color: accent,
          zIndex: 12,
        }),
      ];
      cursorY += kickerH + Math.round(14 * scale);

      els.push(
        makeText({
          type: 'heading',
          name: 'Story Content Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: cursorY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          letterSpacing: -15,
          lineHeight: 1.14,
          color: ink,
          zIndex: 12,
        })
      );
      cursorY += headFit.height + Math.round(20 * scale);

      const pillGap = Math.round(14 * scale);
      const pillW = Math.round((contentW - pillGap * (pillLabels.length - 1)) / pillLabels.length);
      pillLabels.forEach((label, idx) => {
        const px = padX + idx * (pillW + pillGap);
        els.push(
          makeShape({
            type: 'rect',
            name: `Story Pill Chip ${idx + 1}`,
            role: 'decor',
            x: px,
            y: cursorY,
            width: pillW,
            height: pillH,
            borderRadius: Math.round(pillH / 2),
            fill: cardBg,
            stroke: cardBorder,
            strokeWidth: 1.5,
            zIndex: 8,
          }),
          makeText({
            type: 'text',
            name: `Story Pill Label ${idx + 1}`,
            role: 'badge',
            text: label,
            x: px + Math.round(10 * scale),
            y: cursorY + Math.round((pillH - Math.round(26 * scale)) / 2),
            width: pillW - Math.round(20 * scale),
            height: Math.round(26 * scale),
            fontFamily: bodyFont,
            fontSize: Math.max(18, Math.round(20 * scale)),
            fontWeight: 600,
            textAlign: 'center',
            color: ink,
            zIndex: 12,
          })
        );
      });
      cursorY += pillH + Math.round(22 * scale);

      els.push(
        makeShape({
          type: 'rect',
          name: 'Story White Insight Card',
          role: 'decor',
          x: padX,
          y: cursorY,
          width: contentW,
          height: cardH,
          borderRadius: Math.round(24 * scale),
          fill: cardBg,
          stroke: cardBorder,
          strokeWidth: 1.5,
          zIndex: 8,
        }),
        makeText({
          type: 'text',
          name: 'Story Card Title',
          role: 'supporting',
          text: cardTitle,
          x: padX + cardPadX,
          y: cursorY + cardPadY,
          width: cardInnerW,
          height: cardTitleFit.height,
          fontFamily: headingFont,
          fontSize: cardTitleFit.fontSize,
          fontWeight: 700,
          lineHeight: 1.28,
          color: accent,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Story Card Body',
          role: 'body',
          text: cardBody,
          x: padX + cardPadX,
          y: cursorY + cardPadY + cardTitleFit.height + Math.round(12 * scale),
          width: cardInnerW,
          height: cardBodyFit.height,
          fontFamily: bodyFont,
          fontSize: cardBodyFit.fontSize,
          fontWeight: 400,
          lineHeight: 1.48,
          color: ink,
          zIndex: 12,
        })
      );
      cursorY += cardH + Math.round(24 * scale);

      els.push(
        makeText({
          type: 'text',
          name: 'Story Accent Takeaway',
          role: 'kicker',
          text: closingLine,
          x: padX,
          y: cursorY,
          width: contentW,
          height: closingFit.height,
          fontFamily: headingFont,
          fontSize: closingFit.fontSize,
          fontWeight: 800,
          color: accent,
          zIndex: 12,
        })
      );

      return els;
    }

    case 'comparison': {
      // Slide 03 layout: intro line -> white pill card (before) -> downward arrow -> solid accent banner card (after) -> kicker + bold punchline
      const [beforeRaw, afterRaw] = splitComparisonParts(body);
      const introText = supporting || 'Pelan-pelan mulai berpindah...';
      const introFit = fitTextBlock(
        introText,
        contentW,
        Math.round(availH * 0.1),
        Math.round(26 * scale),
        18,
        1.35
      );
      const beforeFit = fitTextBlock(
        beforeRaw,
        cardInnerW,
        Math.round(availH * 0.14),
        Math.round(25 * scale),
        18,
        1.36
      );
      const afterFit = fitTextBlock(
        afterRaw,
        cardInnerW,
        Math.round(availH * 0.18),
        Math.round(25 * scale),
        18,
        1.38
      );
      const headFit = fitTextBlock(
        headline,
        contentW,
        Math.round(availH * 0.22),
        Math.round(46 * scale),
        Math.round(26 * scale),
        1.14,
        -20
      );

      const beforeCardH = beforeFit.height + Math.round(36 * scale);
      const arrowH = Math.round(42 * scale);
      const afterCardH = afterFit.height + Math.round(44 * scale);
      const subKickerH = Math.round(32 * scale);
      const totalH =
        introFit.height +
        Math.round(20 * scale) +
        beforeCardH +
        Math.round(12 * scale) +
        arrowH +
        Math.round(12 * scale) +
        afterCardH +
        Math.round(32 * scale) +
        subKickerH +
        Math.round(12 * scale) +
        headFit.height;
      let cursorY = topSafeY + Math.max(Math.round(12 * scale), Math.round((availH - totalH) / 2));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'text',
          name: 'Compare Intro Line',
          role: 'body',
          text: introText,
          x: padX,
          y: cursorY,
          width: contentW,
          height: introFit.height,
          fontFamily: bodyFont,
          fontSize: introFit.fontSize,
          fontWeight: 400,
          lineHeight: 1.35,
          color: ink,
          zIndex: 12,
        }),
      ];
      cursorY += introFit.height + Math.round(20 * scale);

      els.push(
        makeShape({
          type: 'rect',
          name: 'Compare Before Pill Card',
          role: 'decor',
          x: padX,
          y: cursorY,
          width: contentW,
          height: beforeCardH,
          borderRadius: Math.round(20 * scale),
          fill: cardBg,
          stroke: cardBorder,
          strokeWidth: 1.5,
          zIndex: 8,
        }),
        makeText({
          type: 'paragraph',
          name: 'Compare Before Copy',
          role: 'body',
          text: beforeRaw,
          x: padX + cardPadX,
          y: cursorY + Math.round(18 * scale),
          width: cardInnerW,
          height: beforeFit.height,
          fontFamily: bodyFont,
          fontSize: beforeFit.fontSize,
          fontWeight: 500,
          lineHeight: 1.36,
          color: mute,
          zIndex: 12,
        })
      );
      cursorY += beforeCardH + Math.round(12 * scale);

      els.push(
        makeText({
          type: 'text',
          name: 'Compare Shift Arrow',
          role: 'badge',
          text: '↓',
          x: padX + Math.round(16 * scale),
          y: cursorY,
          width: Math.round(56 * scale),
          height: arrowH,
          fontFamily: headingFont,
          fontSize: Math.max(18, Math.round(36 * scale)),
          fontWeight: 700,
          color: accent,
          zIndex: 12,
        })
      );
      cursorY += arrowH + Math.round(12 * scale);

      els.push(
        makeShape({
          type: 'rect',
          name: 'Compare After Accent Card',
          role: 'decor',
          x: padX,
          y: cursorY,
          width: contentW,
          height: afterCardH,
          borderRadius: Math.round(22 * scale),
          fill: accent,
          zIndex: 8,
        }),
        makeText({
          type: 'paragraph',
          name: 'Compare After Copy',
          role: 'body',
          text: afterRaw,
          x: padX + cardPadX,
          y: cursorY + Math.round(22 * scale),
          width: cardInnerW,
          height: afterFit.height,
          fontFamily: bodyFont,
          fontSize: afterFit.fontSize,
          fontWeight: 700,
          lineHeight: 1.38,
          color: '#FFFFFF',
          zIndex: 12,
        })
      );
      cursorY += afterCardH + Math.round(32 * scale);

      els.push(
        makeText({
          type: 'text',
          name: 'Compare Sub Kicker',
          role: 'kicker',
          text: 'Poin pentingnya...',
          x: padX,
          y: cursorY,
          width: contentW,
          height: subKickerH,
          fontFamily: bodyFont,
          fontSize: Math.max(18, Math.round(24 * scale)),
          fontWeight: 700,
          color: accent,
          zIndex: 12,
        })
      );
      cursorY += subKickerH + Math.round(12 * scale);

      els.push(
        makeText({
          type: 'heading',
          name: 'Compare Punchline Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: cursorY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          letterSpacing: -20,
          lineHeight: 1.14,
          color: ink,
          zIndex: 12,
        })
      );

      return els;
    }

    case 'image-text':
    case 'full-image': {
      // Slide 04 layout: narrative intro paragraph + large elevated white story card with uppercase label + takeaway line
      const leadHeadFit = fitTextBlock(
        headline,
        contentW,
        Math.round(availH * 0.24),
        Math.round(32 * scale),
        Math.round(20 * scale),
        1.32
      );
      const cardCopy =
        body || 'Saat mencoba menyederhanakan proses, akar masalah justru terlihat jelas ketika kita berani menuliskannya.';
      const cardCopyFit = fitTextBlock(
        cardCopy,
        cardInnerW,
        Math.round(availH * 0.34),
        Math.round(25 * scale),
        18,
        1.48
      );
      const labelText = (supporting || 'CATATAN PROSES').toUpperCase();
      const labelH = Math.round(30 * scale);
      const takeawayText = 'Langkah kecil yang konsisten selalu menang.';
      const takeawayFit = fitTextBlock(
        takeawayText,
        contentW,
        Math.round(64 * scale),
        Math.round(30 * scale),
        Math.round(20 * scale),
        1.25
      );

      const cardH = cardPadY + labelH + Math.round(16 * scale) + cardCopyFit.height + cardPadY;
      const totalH = leadHeadFit.height + Math.round(28 * scale) + cardH + Math.round(28 * scale) + takeawayFit.height;
      let cursorY = topSafeY + Math.max(Math.round(12 * scale), Math.round((availH - totalH) / 2));

      return [
        ...chromeEls,
        makeText({
          type: 'heading',
          name: 'Narrative Lead Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: cursorY,
          width: contentW,
          height: leadHeadFit.height,
          fontFamily: headingFont,
          fontSize: leadHeadFit.fontSize,
          fontWeight: 700,
          lineHeight: 1.32,
          color: ink,
          zIndex: 12,
        }),
        makeShape({
          type: 'rect',
          name: 'Story Feature White Card',
          role: 'decor',
          x: padX,
          y: (cursorY += leadHeadFit.height + Math.round(28 * scale)),
          width: contentW,
          height: cardH,
          borderRadius: Math.round(24 * scale),
          fill: cardBg,
          stroke: cardBorder,
          strokeWidth: 1.5,
          zIndex: 8,
        }),
        makeShape({
          type: 'circle',
          name: 'Story Card Accent Marker',
          role: 'decor',
          x: padX + cardPadX,
          y: cursorY + cardPadY + Math.round(6 * scale),
          width: Math.round(16 * scale),
          height: Math.round(16 * scale),
          fill: accent,
          zIndex: 12,
        }),
        makeText({
          type: 'text',
          name: 'Story Card Uppercase Label',
          role: 'badge',
          text: labelText,
          x: padX + cardPadX + Math.round(28 * scale),
          y: cursorY + cardPadY,
          width: cardInnerW - Math.round(28 * scale),
          height: labelH,
          fontFamily: bodyFont,
          fontSize: Math.max(18, Math.round(18 * scale)),
          fontWeight: 700,
          letterSpacing: 130,
          textTransform: 'uppercase',
          color: accent,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Story Card Narrative Body',
          role: 'body',
          text: cardCopy,
          x: padX + cardPadX,
          y: cursorY + cardPadY + labelH + Math.round(16 * scale),
          width: cardInnerW,
          height: cardCopyFit.height,
          fontFamily: bodyFont,
          fontSize: cardCopyFit.fontSize,
          fontWeight: 400,
          lineHeight: 1.48,
          color: ink,
          zIndex: 12,
        }),
        makeText({
          type: 'text',
          name: 'Story Bottom Takeaway',
          role: 'kicker',
          text: takeawayText,
          x: padX,
          y: cursorY + cardH + Math.round(28 * scale),
          width: contentW,
          height: takeawayFit.height,
          fontFamily: headingFont,
          fontSize: takeawayFit.fontSize,
          fontWeight: 800,
          color: accent,
          zIndex: 12,
        }),
      ];
    }

    case 'big-typography': {
      // Slide 05 layout: short intro -> solid deep accent banner quote card -> explanation paragraph -> white reflection card
      const introCopy = supporting || 'Satu hal yang sering terlewat...';
      const introFit = fitTextBlock(introCopy, contentW, Math.round(availH * 0.1), Math.round(26 * scale), 18, 1.35);
      const quoteFit = fitTextBlock(
        headline,
        cardInnerW,
        Math.round(availH * 0.28),
        Math.round(40 * scale),
        Math.round(24 * scale),
        1.18,
        -15
      );
      const midBody = body || 'Saat semuanya disederhanakan ke satu alur yang jelas, hasilnya bertahan jauh lebih lama.';
      const midFit = fitTextBlock(midBody, contentW, Math.round(availH * 0.18), Math.round(25 * scale), 18, 1.44);
      const calloutText = 'Bukan karena kurang mampu, tapi karena belum punya ritmenya.';
      const calloutFit = fitTextBlock(calloutText, cardInnerW, Math.round(availH * 0.14), Math.round(24 * scale), 18, 1.38);

      const bannerPadY = Math.round(32 * scale);
      const quoteMarkH = Math.round(36 * scale);
      const bannerH = bannerPadY + quoteMarkH + Math.round(6 * scale) + quoteFit.height + bannerPadY;
      const calloutCardH = Math.round(36 * scale) + calloutFit.height;
      const totalH =
        introFit.height +
        Math.round(22 * scale) +
        bannerH +
        Math.round(26 * scale) +
        midFit.height +
        Math.round(22 * scale) +
        calloutCardH;
      let cursorY = topSafeY + Math.max(Math.round(12 * scale), Math.round((availH - totalH) / 2));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'text',
          name: 'Display Banner Intro',
          role: 'kicker',
          text: introCopy,
          x: padX,
          y: cursorY,
          width: contentW,
          height: introFit.height,
          fontFamily: bodyFont,
          fontSize: introFit.fontSize,
          fontWeight: 500,
          color: mute,
          zIndex: 12,
        }),
      ];
      cursorY += introFit.height + Math.round(22 * scale);

      els.push(
        makeShape({
          type: 'rect',
          name: 'Display Accent Quote Banner',
          role: 'decor',
          x: padX,
          y: cursorY,
          width: contentW,
          height: bannerH,
          borderRadius: Math.round(24 * scale),
          fill: accent,
          zIndex: 8,
        }),
        makeText({
          type: 'text',
          name: 'Display Banner Quote Mark',
          role: 'badge',
          text: '“',
          x: padX + cardPadX,
          y: cursorY + bannerPadY - Math.round(6 * scale),
          width: Math.round(48 * scale),
          height: quoteMarkH,
          fontFamily: headingFont,
          fontSize: Math.round(48 * scale),
          fontWeight: 800,
          color: softLightOnAccent,
          zIndex: 12,
        }),
        makeText({
          type: 'heading',
          name: 'Display Banner Statement',
          role: 'headline',
          text: headline,
          x: padX + cardPadX,
          y: cursorY + bannerPadY + quoteMarkH + Math.round(6 * scale),
          width: cardInnerW,
          height: quoteFit.height,
          fontFamily: headingFont,
          fontSize: quoteFit.fontSize,
          fontWeight: 800,
          letterSpacing: -15,
          lineHeight: 1.18,
          color: '#FFFFFF',
          zIndex: 12,
        })
      );
      cursorY += bannerH + Math.round(26 * scale);

      els.push(
        makeText({
          type: 'paragraph',
          name: 'Display Middle Explanation',
          role: 'body',
          text: midBody,
          x: padX,
          y: cursorY,
          width: contentW,
          height: midFit.height,
          fontFamily: bodyFont,
          fontSize: midFit.fontSize,
          fontWeight: 400,
          lineHeight: 1.44,
          color: mute,
          zIndex: 12,
        })
      );
      cursorY += midFit.height + Math.round(22 * scale);

      els.push(
        makeShape({
          type: 'rect',
          name: 'Display Bottom White Callout',
          role: 'decor',
          x: padX,
          y: cursorY,
          width: contentW,
          height: calloutCardH,
          borderRadius: Math.round(20 * scale),
          fill: cardBg,
          stroke: cardBorder,
          strokeWidth: 1.5,
          zIndex: 8,
        }),
        makeText({
          type: 'text',
          name: 'Display Callout Text',
          role: 'supporting',
          text: calloutText,
          x: padX + cardPadX,
          y: cursorY + Math.round(18 * scale),
          width: cardInnerW,
          height: calloutFit.height,
          fontFamily: bodyFont,
          fontSize: calloutFit.fontSize,
          fontWeight: 700,
          lineHeight: 1.38,
          color: ink,
          zIndex: 12,
        })
      );

      return els;
    }

    case 'statistics': {
      // Slide 06 layout: accent kicker -> bold headline -> white card with left circular #5B3FD3 badge -> commentary -> bold accent teaser ->
      const kickerCopy = supporting || 'Dari situ kita belajar...';
      const kickerH = Math.round(34 * scale);
      const headFit = fitTextBlock(
        headline,
        contentW,
        Math.round(availH * 0.24),
        Math.round(44 * scale),
        Math.round(26 * scale),
        1.14,
        -20
      );
      const metricMatch = headline.match(/(\d+(?:[.,]\d+)?%|\d+\s*[xX+]|\d{1,3})/);
      const badgeToken = metricMatch?.[1]?.trim() || '?';
      const circleD = Math.round(76 * scale);
      const cardTextW = cardInnerW - circleD - Math.round(22 * scale);
      const cardQuestion =
        body.split(/(?<=[.!?])\s+/)[0] || 'Apa satu langkah paling sederhana untuk memulai hari ini?';
      const cardQuestionFit = fitTextBlock(
        cardQuestion,
        cardTextW,
        Math.round(availH * 0.16),
        Math.round(25 * scale),
        18,
        1.34
      );
      const commentBody = body || 'Perubahan kecil yang dilakukan terus-menerus memberi dampak jauh lebih besar.';
      const bodyFit = fitTextBlock(
        commentBody,
        contentW,
        Math.round(availH * 0.16),
        Math.round(25 * scale),
        18,
        1.45
      );
      const teaserText = 'Sekarang saatnya eksekusi... →';
      const teaserH = Math.round(38 * scale);

      const boxH = Math.max(circleD + Math.round(32 * scale), cardQuestionFit.height + Math.round(40 * scale));
      const totalH =
        kickerH +
        Math.round(14 * scale) +
        headFit.height +
        Math.round(26 * scale) +
        boxH +
        Math.round(24 * scale) +
        bodyFit.height +
        Math.round(20 * scale) +
        teaserH;
      let cursorY = topSafeY + Math.max(Math.round(12 * scale), Math.round((availH - totalH) / 2));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'text',
          name: 'Stats Eyebrow Kicker',
          role: 'kicker',
          text: kickerCopy,
          x: padX,
          y: cursorY,
          width: contentW,
          height: kickerH,
          fontFamily: bodyFont,
          fontSize: Math.max(18, Math.round(24 * scale)),
          fontWeight: 700,
          color: accent,
          zIndex: 12,
        }),
      ];
      cursorY += kickerH + Math.round(14 * scale);

      els.push(
        makeText({
          type: 'heading',
          name: 'Stats Highlight Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: cursorY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          letterSpacing: -20,
          lineHeight: 1.14,
          color: ink,
          zIndex: 12,
        })
      );
      cursorY += headFit.height + Math.round(26 * scale);

      const badgeX = padX + Math.round(24 * scale);
      const badgeY = cursorY + Math.round((boxH - circleD) / 2);
      els.push(
        makeShape({
          type: 'rect',
          name: 'Stats White Feature Card',
          role: 'decor',
          x: padX,
          y: cursorY,
          width: contentW,
          height: boxH,
          borderRadius: Math.round(22 * scale),
          fill: cardBg,
          stroke: cardBorder,
          strokeWidth: 1.5,
          zIndex: 8,
        }),
        makeShape({
          type: 'circle',
          name: 'Stats Metric Circle',
          role: 'decor',
          x: badgeX,
          y: badgeY,
          width: circleD,
          height: circleD,
          fill: accent,
          zIndex: 10,
        }),
        makeText({
          type: 'text',
          name: 'Stats Circle Token',
          role: 'badge',
          text: badgeToken,
          x: badgeX + Math.round(4 * scale),
          y: badgeY + Math.round((circleD - Math.round(32 * scale)) / 2),
          width: circleD - Math.round(8 * scale),
          height: Math.round(32 * scale),
          fontFamily: headingFont,
          fontSize: Math.max(18, Math.round(badgeToken.length > 3 ? 22 * scale : 30 * scale)),
          fontWeight: 800,
          textAlign: 'center',
          color: '#FFFFFF',
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Stats Feature Callout',
          role: 'supporting',
          text: cardQuestion,
          x: badgeX + circleD + Math.round(22 * scale),
          y: cursorY + Math.round((boxH - cardQuestionFit.height) / 2),
          width: cardTextW,
          height: cardQuestionFit.height,
          fontFamily: bodyFont,
          fontSize: cardQuestionFit.fontSize,
          fontWeight: 700,
          lineHeight: 1.34,
          color: ink,
          zIndex: 12,
        })
      );
      cursorY += boxH + Math.round(24 * scale);

      els.push(
        makeText({
          type: 'paragraph',
          name: 'Stats Explanation Body',
          role: 'body',
          text: commentBody,
          x: padX,
          y: cursorY,
          width: contentW,
          height: bodyFit.height,
          fontFamily: bodyFont,
          fontSize: bodyFit.fontSize,
          fontWeight: 400,
          lineHeight: 1.45,
          color: mute,
          zIndex: 12,
        })
      );
      cursorY += bodyFit.height + Math.round(20 * scale);

      els.push(
        makeText({
          type: 'text',
          name: 'Stats Accent Teaser',
          role: 'kicker',
          text: teaserText,
          x: padX,
          y: cursorY,
          width: contentW,
          height: teaserH,
          fontFamily: headingFont,
          fontSize: Math.max(18, Math.round(29 * scale)),
          fontWeight: 800,
          color: accent,
          zIndex: 12,
        })
      );

      return els;
    }

    case 'numbered-list': {
      // Slide 07 layout: subtle note -> bold headline -> stacked pill cards (1..N-1 white, final N in solid #5B3FD3)
      const items = extractListPoints(body).slice(0, 4);
      const topNote = supporting || 'Bukan sekadar menambah jam kerja tanpa arah.';
      const noteFit = fitTextBlock(
        topNote,
        contentW,
        Math.round(availH * 0.1),
        Math.round(23 * scale),
        18,
        1.32
      );
      const headFit = fitTextBlock(
        headline,
        contentW,
        Math.round(availH * 0.15),
        Math.round(44 * scale),
        Math.round(26 * scale),
        1.14,
        -20
      );

      const listGap = Math.round(14 * scale);
      const closingNote = 'Ritme yang tenang selalu lebih tahan lama daripada langkah tergesa.';
      const closingFit = fitTextBlock(
        closingNote,
        contentW,
        Math.round(availH * 0.12),
        Math.round(23 * scale),
        18,
        1.42
      );

      const fixedVertical =
        noteFit.height +
        Math.round(14 * scale) +
        headFit.height +
        Math.round(22 * scale) +
        Math.round(22 * scale) +
        closingFit.height;
      const budgetForCards = Math.max(Math.round(220 * scale), availH - fixedVertical - Math.round(16 * scale));
      const perCardMaxH = Math.floor((budgetForCards - listGap * Math.max(0, items.length - 1)) / Math.max(1, items.length));

      const circleD = Math.round(48 * scale);
      const textXOffset = Math.round(24 * scale) + circleD + Math.round(20 * scale);
      const itemW = contentW - textXOffset - Math.round(24 * scale);

      const measuredItems = items.map((itemText) => {
        const fit = fitTextBlock(
          itemText,
          itemW,
          Math.max(Math.round(44 * scale), perCardMaxH - Math.round(28 * scale)),
          Math.round(26 * scale),
          18,
          1.34
        );
        const cardH = Math.max(circleD + Math.round(28 * scale), fit.height + Math.round(30 * scale));
        return { text: itemText, fit, cardH };
      });

      const cardsTotalH =
        measuredItems.reduce((acc, m) => acc + m.cardH, 0) +
        listGap * Math.max(0, measuredItems.length - 1);
      const totalH = fixedVertical + cardsTotalH;
      let cursorY = topSafeY + Math.max(Math.round(10 * scale), Math.round((availH - totalH) / 2));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'text',
          name: 'List Top Subtle Note',
          role: 'kicker',
          text: topNote,
          x: padX,
          y: cursorY,
          width: contentW,
          height: noteFit.height,
          fontFamily: bodyFont,
          fontSize: noteFit.fontSize,
          fontWeight: 500,
          lineHeight: 1.32,
          color: mute,
          zIndex: 12,
        }),
      ];
      cursorY += noteFit.height + Math.round(14 * scale);

      els.push(
        makeText({
          type: 'heading',
          name: 'List Main Headline',
          role: 'headline',
          text: headline,
          x: padX,
          y: cursorY,
          width: contentW,
          height: headFit.height,
          fontFamily: headingFont,
          fontSize: headFit.fontSize,
          fontWeight: 800,
          letterSpacing: -20,
          lineHeight: 1.14,
          color: ink,
          zIndex: 12,
        })
      );
      cursorY += headFit.height + Math.round(22 * scale);

      measuredItems.forEach((m, idx) => {
        const isLastHighlight = idx === measuredItems.length - 1;
        const rowFill = isLastHighlight ? accent : cardBg;
        const circleFill = isLastHighlight ? '#FFFFFF' : softTint;
        const textFill = isLastHighlight ? '#FFFFFF' : ink;
        const circleX = padX + Math.round(24 * scale);
        const circleY = cursorY + Math.round((m.cardH - circleD) / 2);

        els.push(
          makeShape({
            type: 'rect',
            name: `List Step Card ${idx + 1}`,
            role: 'decor',
            x: padX,
            y: cursorY,
            width: contentW,
            height: m.cardH,
            borderRadius: Math.round(20 * scale),
            fill: rowFill,
            stroke: isLastHighlight ? undefined : cardBorder,
            strokeWidth: isLastHighlight ? undefined : 1.5,
            zIndex: 8,
          }),
          makeShape({
            type: 'circle',
            name: `List Step Circle ${idx + 1}`,
            role: 'decor',
            x: circleX,
            y: circleY,
            width: circleD,
            height: circleD,
            fill: circleFill,
            zIndex: 10,
          }),
          makeText({
            type: 'text',
            name: `List Step Number ${idx + 1}`,
            role: 'badge',
            text: `${idx + 1}`,
            x: circleX + Math.round(4 * scale),
            y: circleY + Math.round((circleD - Math.round(24 * scale)) / 2),
            width: circleD - Math.round(8 * scale),
            height: Math.round(24 * scale),
            fontFamily: headingFont,
            fontSize: Math.max(18, Math.round(20 * scale)),
            fontWeight: 800,
            textAlign: 'center',
            color: accent,
            zIndex: 12,
          }),
          makeText({
            type: 'paragraph',
            name: `List Item ${idx + 1}`,
            role: 'body',
            text: m.text,
            x: padX + textXOffset,
            y: cursorY + Math.round((m.cardH - m.fit.height) / 2),
            width: itemW,
            height: m.fit.height,
            fontFamily: bodyFont,
            fontSize: m.fit.fontSize,
            fontWeight: 700,
            lineHeight: 1.34,
            color: textFill,
            zIndex: 12,
          })
        );
        cursorY += m.cardH + listGap;
      });

      cursorY += Math.round(8 * scale);
      els.push(
        makeText({
          type: 'paragraph',
          name: 'List Bottom Reflection',
          role: 'body',
          text: closingNote,
          x: padX,
          y: cursorY,
          width: contentW,
          height: closingFit.height,
          fontFamily: bodyFont,
          fontSize: closingFit.fontSize,
          fontWeight: 500,
          lineHeight: 1.42,
          color: mute,
          zIndex: 12,
        })
      );

      return els;
    }

    case 'quote': {
      // Slide 08 layout: lead sentence -> large pure white rounded reflection card with uppercase label, quote body & bold accent closer
      const leadCopy = 'Berhenti memaksa semuanya selesai sekaligus.';
      const leadFit = fitTextBlock(leadCopy, contentW, Math.round(availH * 0.1), Math.round(25 * scale), 18, 1.35);
      const labelText = (supporting || 'REFLEKSI').toUpperCase();
      const labelH = Math.round(30 * scale);
      const quoteFit = fitTextBlock(
        headline,
        cardInnerW,
        Math.round(availH * 0.34),
        Math.round(36 * scale),
        Math.round(22 * scale),
        1.32,
        -10
      );
      const closerCopy = body || 'Beri ruang untuk berproses sebelum melangkah lagi.';
      const closerFit = fitTextBlock(
        closerCopy,
        cardInnerW,
        Math.round(availH * 0.16),
        Math.round(25 * scale),
        18,
        1.4
      );

      const boxPadY = Math.round(36 * scale);
      const cardH =
        boxPadY +
        labelH +
        Math.round(20 * scale) +
        quoteFit.height +
        Math.round(26 * scale) +
        closerFit.height +
        boxPadY;
      const totalH = leadFit.height + Math.round(28 * scale) + cardH;
      let cursorY = topSafeY + Math.max(Math.round(12 * scale), Math.round((availH - totalH) / 2));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'text',
          name: 'Quote Top Lead',
          role: 'kicker',
          text: leadCopy,
          x: padX,
          y: cursorY,
          width: contentW,
          height: leadFit.height,
          fontFamily: bodyFont,
          fontSize: leadFit.fontSize,
          fontWeight: 500,
          color: mute,
          zIndex: 12,
        }),
      ];
      cursorY += leadFit.height + Math.round(28 * scale);

      els.push(
        makeShape({
          type: 'rect',
          name: 'Quote White Reflection Card',
          role: 'decor',
          x: padX,
          y: cursorY,
          width: contentW,
          height: cardH,
          borderRadius: Math.round(26 * scale),
          fill: cardBg,
          stroke: cardBorder,
          strokeWidth: 1.5,
          zIndex: 8,
        }),
        makeShape({
          type: 'circle',
          name: 'Quote Card Accent Dot',
          role: 'decor',
          x: padX + cardPadX,
          y: cursorY + boxPadY + Math.round(6 * scale),
          width: Math.round(16 * scale),
          height: Math.round(16 * scale),
          fill: accent,
          zIndex: 12,
        }),
        makeText({
          type: 'text',
          name: 'Quote Card Label',
          role: 'badge',
          text: labelText,
          x: padX + cardPadX + Math.round(28 * scale),
          y: cursorY + boxPadY,
          width: cardInnerW - Math.round(28 * scale),
          height: labelH,
          fontFamily: bodyFont,
          fontSize: Math.max(18, Math.round(18 * scale)),
          fontWeight: 700,
          letterSpacing: 140,
          textTransform: 'uppercase',
          color: accent,
          zIndex: 12,
        }),
        makeText({
          type: 'heading',
          name: 'Quote Card Body',
          role: 'headline',
          text: headline,
          x: padX + cardPadX,
          y: cursorY + boxPadY + labelH + Math.round(20 * scale),
          width: cardInnerW,
          height: quoteFit.height,
          fontFamily: headingFont,
          fontSize: quoteFit.fontSize,
          fontWeight: 600,
          letterSpacing: -10,
          lineHeight: 1.32,
          color: ink,
          zIndex: 12,
        }),
        makeText({
          type: 'paragraph',
          name: 'Quote Card Accent Closer',
          role: 'body',
          text: closerCopy,
          x: padX + cardPadX,
          y: cursorY + boxPadY + labelH + Math.round(20 * scale) + quoteFit.height + Math.round(26 * scale),
          width: cardInnerW,
          height: closerFit.height,
          fontFamily: bodyFont,
          fontSize: closerFit.fontSize,
          fontWeight: 700,
          lineHeight: 1.4,
          color: accent,
          zIndex: 12,
        })
      );

      return els;
    }

    case 'cta-closing':
    default: {
      // Slide 09 layout: lead-in line + solid #5B3FD3 core thesis card + accent transition + crisp CTA message + hairline divider + dynamic sign-off
      const leadInText = supporting || 'Karena pada akhirnya, berkarya adalah';
      const leadInFit = fitTextBlock(leadInText, contentW, Math.round(availH * 0.1), Math.round(26 * scale), 18, 1.35);
      const cardKickerH = Math.round(28 * scale);
      const thesisFit = fitTextBlock(
        headline,
        cardInnerW,
        Math.round(availH * 0.28),
        Math.round(42 * scale),
        Math.round(24 * scale),
        1.18,
        -15
      );
      const transitionText = 'Dan ingat...';
      const transitionH = Math.round(32 * scale);
      const closingBody = body || 'Konsistensi tenang selalu memberi hasil yang jauh lebih kokoh.';
      const closingFit = fitTextBlock(
        closingBody,
        contentW,
        Math.round(availH * 0.16),
        Math.round(30 * scale),
        18,
        1.28
      );
      const signOffText = author.displayName || 'Tim Redaksi';
      const signOffH = Math.round(58 * scale);

      const bannerPadY = Math.round(34 * scale);
      const bannerH = bannerPadY + cardKickerH + Math.round(14 * scale) + thesisFit.height + bannerPadY;
      const totalH =
        leadInFit.height +
        Math.round(22 * scale) +
        bannerH +
        Math.round(28 * scale) +
        transitionH +
        Math.round(10 * scale) +
        closingFit.height +
        Math.round(28 * scale) +
        2 +
        Math.round(20 * scale) +
        signOffH;
      let cursorY = topSafeY + Math.max(Math.round(10 * scale), Math.round((availH - totalH) / 2));

      const els: SlideElement[] = [
        ...chromeEls,
        makeText({
          type: 'text',
          name: 'CTA Lead Sentence',
          role: 'kicker',
          text: leadInText,
          x: padX,
          y: cursorY,
          width: Math.round(contentW * 0.88),
          height: leadInFit.height,
          fontFamily: bodyFont,
          fontSize: leadInFit.fontSize,
          fontWeight: 500,
          lineHeight: 1.35,
          color: ink,
          zIndex: 12,
        }),
        makeShape({
          type: 'circle',
          name: 'CTA Accent Sparkle',
          role: 'decor',
          x: width - padX - Math.round(34 * scale),
          y: cursorY + Math.round(4 * scale),
          width: Math.round(28 * scale),
          height: Math.round(28 * scale),
          fill: sparkleCol,
          zIndex: 10,
        }),
      ];
      cursorY += leadInFit.height + Math.round(22 * scale);

      els.push(
        makeShape({
          type: 'rect',
          name: 'CTA Thesis Accent Card',
          role: 'decor',
          x: padX,
          y: cursorY,
          width: contentW,
          height: bannerH,
          borderRadius: Math.round(26 * scale),
          fill: accent,
          zIndex: 8,
        }),
        makeText({
          type: 'text',
          name: 'CTA Card Kicker',
          role: 'badge',
          text: 'INTI CATATAN',
          x: padX + cardPadX,
          y: cursorY + bannerPadY,
          width: cardInnerW,
          height: cardKickerH,
          fontFamily: bodyFont,
          fontSize: Math.max(18, Math.round(18 * scale)),
          fontWeight: 700,
          letterSpacing: 150,
          textTransform: 'uppercase',
          color: softLightOnAccent,
          zIndex: 12,
        }),
        makeText({
          type: 'heading',
          name: 'CTA Core Thesis Headline',
          role: 'headline',
          text: headline,
          x: padX + cardPadX,
          y: cursorY + bannerPadY + cardKickerH + Math.round(14 * scale),
          width: cardInnerW,
          height: thesisFit.height,
          fontFamily: headingFont,
          fontSize: thesisFit.fontSize,
          fontWeight: 800,
          letterSpacing: -15,
          lineHeight: 1.18,
          color: '#FFFFFF',
          zIndex: 12,
        })
      );
      cursorY += bannerH + Math.round(28 * scale);

      els.push(
        makeText({
          type: 'text',
          name: 'CTA Transition Label',
          role: 'kicker',
          text: transitionText,
          x: padX,
          y: cursorY,
          width: contentW,
          height: transitionH,
          fontFamily: bodyFont,
          fontSize: Math.max(18, Math.round(22 * scale)),
          fontWeight: 700,
          color: accent,
          zIndex: 12,
        })
      );
      cursorY += transitionH + Math.round(10 * scale);

      els.push(
        makeText({
          type: 'paragraph',
          name: 'CTA Closing Action Copy',
          role: 'body',
          text: closingBody,
          x: padX,
          y: cursorY,
          width: contentW,
          height: closingFit.height,
          fontFamily: headingFont,
          fontSize: closingFit.fontSize,
          fontWeight: 800,
          lineHeight: 1.28,
          color: ink,
          zIndex: 12,
        })
      );
      cursorY += closingFit.height + Math.round(28 * scale);

      els.push(
        makeShape({
          type: 'rect',
          name: 'CTA Signoff Divider',
          role: 'decor',
          x: padX,
          y: cursorY,
          width: contentW,
          height: 2,
          fill: ruleCol,
          zIndex: 8,
        })
      );
      cursorY += 2 + Math.round(20 * scale);

      els.push(
        makeText({
          type: 'text',
          name: 'CTA Creator Signoff',
          role: 'supporting',
          text: `${hashtagText} • ${signOffText}`,
          x: padX,
          y: cursorY,
          width: contentW,
          height: signOffH,
          fontFamily: bodyFont,
          fontSize: Math.max(18, Math.round(22 * scale)),
          fontWeight: 700,
          color: ink,
          zIndex: 12,
        })
      );

      return els;
    }
  }
}

function isTopChromeElement(el: SlideElement, frameW: number, frameH: number): boolean {
  if (el.role === 'brand' && el.y < frameH * 0.18) return true;
  if (el.y >= frameH * 0.16) return false;
  if (el.role === 'decor' && el.y <= Math.round(16 * (frameW / 1080))) return true;
  const n = el.name.toLowerCase();
  return (
    n.includes('top header') ||
    n.includes('top bar') ||
    n.includes('top rule') ||
    n.includes('top handle') ||
    n.includes('top counter') ||
    n.includes('top index') ||
    n.includes('microblog header') ||
    n.includes('swiss deck counter') ||
    n.includes('espresso slide counter') ||
    n === 'slide counter'
  );
}

function isBottomChromeElement(el: SlideElement, frameH: number, scale: number): boolean {
  const bottomZone = frameH - Math.round(136 * scale);
  if (el.y < bottomZone) return false;
  if (el.role === 'brand') return true;
  const n = el.name.toLowerCase();
  return (
    n.includes('footer') ||
    n.includes('counter') ||
    n.includes('index') ||
    n.includes('action cue') ||
    n.includes('swipe') ||
    n.includes('author') ||
    n.includes('handle') ||
    n.includes('progress')
  );
}

/**
 * Vertically centers all core mid-canvas elements symmetrically between top and bottom chrome.
 * Ensures every slide feels balanced inside its canvas instead of clinging to top/bottom edges.
 */
function centerCoreContentVertically(
  elements: SlideElement[],
  width: number,
  height: number
): SlideElement[] {
  const scale = width / 1080;
  let topChromeMaxY = Math.round(64 * scale);
  let bottomChromeMinY = height - Math.round(98 * scale);

  const coreIndices: number[] = [];

  elements.forEach((el, idx) => {
    const isFullBleedDecor =
      el.role === 'decor' &&
      ((el.y <= 4 && el.height >= height * 0.85) ||
        (el.y < 0 && el.x > width * 0.65));
    if (isFullBleedDecor) return;

    if (isTopChromeElement(el, width, height)) {
      topChromeMaxY = Math.max(topChromeMaxY, el.y + el.height);
      return;
    }
    if (isBottomChromeElement(el, height, scale)) {
      bottomChromeMinY = Math.min(bottomChromeMinY, el.y);
      return;
    }
    coreIndices.push(idx);
  });

  if (coreIndices.length === 0) return elements;

  let minY = Infinity;
  let maxY = -Infinity;
  for (const idx of coreIndices) {
    const el = elements[idx];
    minY = Math.min(minY, el.y);
    maxY = Math.max(maxY, el.y + el.height);
  }

  const topBound = topChromeMaxY + Math.round(24 * scale);
  const bottomBound = bottomChromeMinY - Math.round(24 * scale);
  const availH = bottomBound - topBound;
  const groupH = maxY - minY;
  if (availH <= 0 || groupH <= 0 || groupH >= availH) return elements;

  const targetMinY = topBound + Math.round((availH - groupH) / 2);
  const shiftY = Math.round(targetMinY - minY);
  if (Math.abs(shiftY) < 4) return elements;

  return elements.map((el, idx) =>
    coreIndices.includes(idx) ? { ...el, y: Math.round(el.y + shiftY) } : el
  );
}

/**
 * When expanding a slide taller than 4:5 (e.g. 9:16 1080x1920), builds core geometry inside
 * the 4:5 canonical frame and shifts middle elements cleanly into the center so only the top
 * and bottom margins expand while the focal middle object stays stationary & unstretched.
 */
function expandCoreHeightToTallCanvas(
  elements: SlideElement[],
  width: number,
  coreHeight: number,
  targetHeight: number
): SlideElement[] {
  const scale = width / 1080;
  const centerDelta = Math.round((targetHeight - coreHeight) / 2);
  const bottomDelta = targetHeight - coreHeight;

  return elements.map((el) => {
    // Full-bleed backdrops stretch vertically to fill 9:16 completely
    if (el.role === 'decor' && el.y <= 4 && el.height >= coreHeight - 24) {
      return { ...el, height: targetHeight };
    }
    if (isTopChromeElement(el, width, coreHeight)) {
      return el;
    }
    if (isBottomChromeElement(el, coreHeight, scale)) {
      return { ...el, y: Math.round(el.y + bottomDelta) };
    }
    return { ...el, y: Math.round(el.y + centerDelta) };
  });
}

// ============================================================================
// CUSTOM VISUAL-STYLE SPOTLIGHT RENDERER (Circle / Sparkles / Top-Center Brand)
// ============================================================================
function buildHandDrawnCircleSvg(strokeColor: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 150" fill="none"><path d="M 38 78 C 30 30, 148 12, 245 14 C 350 16, 405 40, 398 78 C 391 118, 290 134, 190 134 C 88 134, 18 112, 24 72 C 30 36, 142 18, 265 22 C 362 25, 404 52, 392 84" stroke="${strokeColor}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`;
}

function buildHandDrawnUnderlineSvg(strokeColor: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 36" fill="none"><path d="M 10 22 C 95 8, 255 10, 350 20 M 24 30 C 125 22, 235 20, 336 27" stroke="${strokeColor}" stroke-width="5.5" stroke-linecap="round" fill="none"/></svg>`;
}

function buildSparkleStarSvg(fillColor: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path d="M24 2 C25.8 17 31 22.2 46 24 C31 25.8 25.8 31 24 46 C22.2 31 17 25.8 2 24 C17 22.2 22.2 17 24 2 Z" fill="${fillColor}"/></svg>`;
}

function buildCustomSpotlightSlide(
  meta: ResolvedSlideMeta,
  vs: CustomThemeVisualStyle
): SlideElement[] {
  const {
    layout,
    width,
    height,
    scale,
    padX,
    contentW,
    bg,
    textMain,
    textSub,
    accent,
    readableAccent,
    headingFont,
    bodyFont,
    slideIndex,
    totalSlides,
    projectTitle,
    headline,
    body,
    supporting,
    author,
    existingImage,
  } = meta;

  if (layout === 'full-image' && existingImage) {
    return renderFullBleedManualPhotoSlide(meta);
  }

  const align: 'center' | 'left' = vs.alignment === 'left' ? 'left' : 'center';
  const accentStyle = vs.accentStyle || 'circle';
  const decoration = vs.decoration || 'sparkles';
  const headerBrand = vs.headerBrand || 'top-center';
  const els: SlideElement[] = [];

  const topLogo = buildSyncedTopLogoElement(meta);
  if (topLogo.element) {
    els.push(topLogo.element);
  }

  if (headerBrand === 'top-center') {
    if (!topLogo.element) {
      els.push(
        makeText({
          type: 'text',
          name: 'Custom Top Brand Signature',
          role: 'brand',
          text: meta.deckBranding?.footerText?.trim() || author.displayName || 'Creator',
          x: Math.round(width * 0.25),
          y: Math.round(64 * scale),
          width: Math.round(width * 0.5),
          height: Math.round(52 * scale),
          fontFamily: headingFont,
          fontSize: Math.round(28 * scale),
          fontWeight: 700,
          lineHeight: 1.08,
          textAlign: 'center',
          color: textMain,
          zIndex: 24,
        })
      );
    }
  } else {
    const footerY = height - Math.round(92 * scale);
    const footer = buildSyncedFooterBrandingElements({
      meta,
      defaultText: `${author.displayName}\n@${author.handle}`,
      footerY,
      textColor: textMain,
      fontSize: Math.round(18 * scale),
      fontWeight: 600,
      lineHeight: 1.28,
      secondaryWidth: Math.round(140 * scale),
      maxWidthLeftRight: 0.52,
    });
    els.push(...footer.elements);
  }

  const topSafeY = Math.max(Math.round(150 * scale), topLogo.reservedTopY);
  const bottomSafeY = height - Math.round(headerBrand === 'top-center' ? 110 * scale : 136 * scale);

  if (layout === 'image-text' && existingImage) {
    return renderManualPhotoSplitSlide(meta, els, topSafeY, bottomSafeY);
  }

  const eyebrowText =
    supporting && supporting.length <= 56
      ? supporting
      : layout === 'cta-closing'
        ? 'CALL TO ACTION'
        : `${projectTitle || 'Editorial'} • ${String(slideIndex + 1).padStart(2, '0')}/${String(Math.max(1, totalSlides)).padStart(2, '0')}`;

  const eyebrowFit = fitTextBlock(
    eyebrowText,
    contentW - Math.round(48 * scale),
    Math.round(56 * scale),
    Math.round(27 * scale),
    Math.round(19 * scale),
    1.28
  );

  const split = splitHeadlineForHighlight(headline);
  const focalText = split ? split.highlight : headline;
  const leadText = split ? split.lead : '';

  const leadFit = leadText
    ? fitTextBlock(
        leadText,
        contentW - Math.round(32 * scale),
        Math.round(height * 0.16),
        Math.round(68 * scale),
        Math.round(40 * scale),
        1.14
      )
    : null;

  const focalFit = fitTextBlock(
    focalText,
    contentW - Math.round(68 * scale),
    Math.round(height * 0.2),
    Math.round(74 * scale),
    Math.round(42 * scale),
    1.12
  );

  const bodyCopy =
    body ||
    (layout === 'cta-closing'
      ? 'Simpan postingan ini dan bagikan ke teman yang membutuhkannya.'
      : 'Penjelasan ringkas dan tajam agar pesan utama langsung dipahami audiens.');
  const bodyFit = fitTextBlock(
    bodyCopy,
    contentW - Math.round(64 * scale),
    Math.round(height * 0.25),
    Math.round(29 * scale),
    Math.round(20 * scale),
    1.44
  );

  const gapEyebrow = Math.round(18 * scale);
  const gapSplit = leadFit ? Math.round(10 * scale) : 0;
  const gapBody = Math.round(34 * scale);
  const totalBlockH =
    eyebrowFit.height +
    gapEyebrow +
    (leadFit ? leadFit.height + gapSplit : 0) +
    focalFit.height +
    gapBody +
    bodyFit.height;

  const blockStartY = Math.max(
    topSafeY,
    topSafeY + Math.round((bottomSafeY - topSafeY - totalBlockH) / 2)
  );

  if (decoration === 'frames') {
    els.push(
      makeShape({
        type: 'rect',
        name: 'Custom Theme Frame Card',
        x: Math.round(padX * 0.65),
        y: Math.max(topSafeY - Math.round(24 * scale), blockStartY - Math.round(36 * scale)),
        width: width - Math.round(padX * 1.3),
        height: Math.min(bottomSafeY - topSafeY + Math.round(48 * scale), totalBlockH + Math.round(72 * scale)),
        fill: meta.surfaceColor || blendHexOverBackground(textMain, bg, 0.06),
        stroke: accent,
        strokeWidth: Math.max(2, Math.round(2 * scale)),
        borderRadius: Math.round(24 * scale),
        zIndex: 2,
      })
    );
  }

  let curY = blockStartY;
  const textX = align === 'center' ? padX + Math.round(24 * scale) : padX;
  const textW = align === 'center' ? contentW - Math.round(48 * scale) : contentW;

  // Eyebrow / lead-in line above headline
  els.push(
    makeText({
      type: 'text',
      name: 'Custom Spotlight Lead-In',
      role: 'kicker',
      text: eyebrowText,
      x: textX,
      y: curY,
      width: textW,
      height: eyebrowFit.height,
      fontFamily: bodyFont,
      fontSize: eyebrowFit.fontSize,
      fontWeight: 500,
      textAlign: align,
      lineHeight: 1.28,
      color: textSub,
      zIndex: 14,
    })
  );
  curY += eyebrowFit.height + gapEyebrow;

  // Optional non-circled lead headline line
  if (leadFit && leadText) {
    els.push(
      makeText({
        type: 'heading',
        name: 'Custom Spotlight Headline Lead',
        role: 'headline',
        text: leadText,
        x: padX,
        y: curY,
        width: contentW,
        height: leadFit.height,
        fontFamily: headingFont,
        fontSize: leadFit.fontSize,
        fontWeight: 700,
        textAlign: align,
        lineHeight: 1.14,
        color: textMain,
        zIndex: 16,
      })
    );
    curY += leadFit.height + gapSplit;
  }

  // Focal headline + hand-drawn accent loop / underline / pill
  const focalY = curY;
  const focalPadX = Math.round(32 * scale);
  const estimatedFocalTextW = Math.min(
    contentW - focalPadX * 2,
    Math.max(
      Math.round(280 * scale),
      Math.round(focalText.length * focalFit.fontSize * 0.56)
    )
  );
  const focalBoxW = Math.min(contentW + Math.round(20 * scale), estimatedFocalTextW + Math.round(130 * scale));
  const focalBoxX =
    align === 'center'
      ? Math.round((width - focalBoxW) / 2)
      : Math.max(Math.round(padX * 0.6), padX - Math.round(24 * scale));

  if (accentStyle === 'circle') {
    const padV = Math.round(30 * scale);
    els.push(
      makeSvg({
        name: 'Custom Hand-Drawn Accent Circle',
        role: 'decor',
        svgContent: buildHandDrawnCircleSvg(accent),
        x: focalBoxX,
        y: focalY - padV,
        width: focalBoxW,
        height: focalFit.height + padV * 2,
        fill: 'transparent',
        stroke: accent,
        zIndex: 18,
      })
    );
  } else if (accentStyle === 'underline') {
    els.push(
      makeSvg({
        name: 'Custom Hand-Drawn Underline',
        role: 'decor',
        svgContent: buildHandDrawnUnderlineSvg(accent),
        x: focalBoxX + Math.round(20 * scale),
        y: focalY + focalFit.height - Math.round(4 * scale),
        width: Math.max(Math.round(220 * scale), focalBoxW - Math.round(40 * scale)),
        height: Math.round(28 * scale),
        fill: 'transparent',
        stroke: accent,
        zIndex: 17,
      })
    );
  } else if (accentStyle === 'pill') {
    const padV = Math.round(10 * scale);
    els.push(
      makeShape({
        type: 'rect',
        name: 'Custom Accent Pill',
        role: 'decor',
        x: focalBoxX + Math.round(16 * scale),
        y: focalY - padV,
        width: Math.max(Math.round(220 * scale), focalBoxW - Math.round(32 * scale)),
        height: focalFit.height + padV * 2,
        fill: accent,
        borderRadius: Math.round(16 * scale),
        zIndex: 12,
      })
    );
  }

  const focalColor =
    accentStyle === 'pill'
      ? pickReadableTextColor(accent, '#141414', '#FFFFFF')
      : accentStyle === 'none'
        ? readableAccent
        : textMain;

  els.push(
    makeText({
      type: 'heading',
      name: 'Custom Spotlight Headline Focus',
      role: 'headline',
      text: focalText,
      x: padX + focalPadX,
      y: focalY,
      width: contentW - focalPadX * 2,
      height: focalFit.height,
      fontFamily: headingFont,
      fontSize: focalFit.fontSize,
      fontWeight: 700,
      textAlign: align,
      lineHeight: 1.12,
      color: focalColor,
      zIndex: 16,
    })
  );

  if (decoration === 'sparkles') {
    const starColor = textMain;
    const starSizeLarge = Math.round(34 * scale);
    const starSizeMed = Math.round(28 * scale);
    const starTopY = Math.max(topSafeY, (leadFit ? focalY - leadFit.height : focalY) + Math.round(6 * scale));
    els.push(
      makeSvg({
        name: 'Sparkle Accent Left',
        role: 'decor',
        svgContent: buildSparkleStarSvg(starColor),
        x: Math.max(Math.round(40 * scale), focalBoxX - Math.round(28 * scale)),
        y: starTopY,
        width: starSizeLarge,
        height: starSizeLarge,
        fill: starColor,
        zIndex: 19,
      }),
      makeSvg({
        name: 'Sparkle Accent Right',
        role: 'decor',
        svgContent: buildSparkleStarSvg(starColor),
        x: Math.min(width - Math.round(74 * scale), focalBoxX + focalBoxW - Math.round(4 * scale)),
        y: focalY + Math.round(focalFit.height * 0.16),
        width: starSizeMed,
        height: starSizeMed,
        fill: starColor,
        zIndex: 19,
      }),
      makeSvg({
        name: 'Sparkle Accent Bottom',
        role: 'decor',
        svgContent: buildSparkleStarSvg(starColor),
        x: Math.max(Math.round(52 * scale), focalBoxX + Math.round(24 * scale)),
        y: focalY + focalFit.height + Math.round(20 * scale),
        width: starSizeMed,
        height: starSizeMed,
        fill: starColor,
        zIndex: 19,
      })
    );
  }

  curY = focalY + focalFit.height + gapBody;

  els.push(
    makeText({
      type: 'paragraph',
      name: 'Custom Spotlight Body',
      role: 'body',
      text: bodyCopy,
      x: padX + Math.round(32 * scale),
      y: curY,
      width: contentW - Math.round(64 * scale),
      height: bodyFit.height,
      fontFamily: bodyFont,
      fontSize: bodyFit.fontSize,
      fontWeight: 500,
      textAlign: align,
      lineHeight: 1.44,
      color: textSub,
      zIndex: 14,
    })
  );

  return els;
}

// ============================================================================
// PUBLIC ENGINE DISPATCH & DECK HELPERS
// ============================================================================
export function buildLayoutElements(
  slide: Pick<Slide, 'headline' | 'body' | 'supportingText' | 'layout' | 'background' | 'imagePrompt' | 'elements'>,
  ctx: LayoutContext
): SlideElement[] {
  const {
    width,
    height,
    slideIndex,
    totalSlides,
    palette,
    headingFont,
    bodyFont,
    brandName,
    authorName,
    projectTitle,
  } = ctx;

  const themeStyle: CarouselThemeStyle = ctx.themeStyle || 'monochrome-ink';
  const padX = Math.round(width * 0.08);
  const contentW = width - padX * 2;
  const scale = width / 1080;

  const bg = slide.background || palette.background;
  const fallbackTextMain = pickReadableTextColor(bg, '#111111', '#F8F6F2');
  const textMain =
    ctx.customPaletteOverride &&
    palette.textPrimary &&
    getContrastRatio(palette.textPrimary, bg) >= 4.0
      ? palette.textPrimary
      : fallbackTextMain;
  const rawSub =
    ctx.customPaletteOverride &&
    palette.textSecondary &&
    getContrastRatio(palette.textSecondary, bg) >= 3.2
      ? palette.textSecondary
      : pickReadableTextColor(bg, '#4A4A4A', '#E5E0D8');
  const textSub =
    getContrastRatio(rawSub, bg) >= 3.2
      ? rawSub
      : pickReadableTextColor(bg, '#1F2933', '#FFFFFF');
  const accent = palette.accent;
  const readableAccent =
    themeStyle === 'monochrome-ink' && !ctx.customPaletteOverride
      ? textMain
      : pickReadableAccentColor(accent, bg, ctx.customPaletteOverride ? 3.0 : 3.5);

  const canonicalCoreH = Math.round(width * 1.25);
  const isTallCanvas = height > canonicalCoreH + 80;
  const buildHeight = isTallCanvas ? canonicalCoreH : height;

  const meta: ResolvedSlideMeta = {
    themeStyle,
    customPaletteOverride: ctx.customPaletteOverride,
    customVisualStyle: ctx.customVisualStyle,
    surfaceColor: palette.surface,
    ctaBgColor: palette.ctaBackground,
    ctaTextColor: palette.ctaText,
    layout: slide.layout,
    width,
    height: buildHeight,
    scale,
    padX,
    contentW,
    bg,
    textMain,
    textSub,
    accent,
    readableAccent,
    headingFont,
    bodyFont,
    slideIndex,
    totalSlides,
    headline: (slide.headline || 'Headline Slide').trim(),
    body: (slide.body || '').trim(),
    supporting: (slide.supportingText || '').trim(),
    imagePrompt: (slide.imagePrompt || '').trim(),
    author: toInitialsAndHandle(
      ctx.deckBranding?.footerText?.trim() || brandName?.trim() || 'Creator'
    ),
    projectTitle: projectTitle || 'Carousel Deck',
    deckBranding: ctx.deckBranding,
    existingImage: slide.elements?.find(
      (el): el is ImageSlideElement => el.type === 'image' && el.role === 'media'
    ),
  };

  if (isTallCanvas && meta.existingImage && slide.layout === 'full-image') {
    return renderFullBleedManualPhotoSlide({ ...meta, height });
  }

  let built: SlideElement[];
  const useCustomSpotlight = Boolean(
    ctx.customPaletteOverride &&
      ctx.customVisualStyle &&
      (ctx.customVisualStyle.accentStyle !== 'pill' ||
        ctx.customVisualStyle.decoration === 'sparkles' ||
        ctx.customVisualStyle.headerBrand === 'top-center')
  );

  if (useCustomSpotlight && ctx.customVisualStyle) {
    built = buildCustomSpotlightSlide(meta, ctx.customVisualStyle);
  } else {
    switch (themeStyle) {
      case 'minimalis-manrope':
        built = buildMinimalisManropeSlide(meta);
        break;
      case 'soft-card-editorial':
        built = buildSoftCardEditorialSlide(meta);
        break;
      case 'obsidian-swiss':
        built = buildObsidianSwissSlide(meta);
        break;
      case 'aura-gradient':
        built = buildAuraGradientSlide(meta);
        break;
      case 'espresso-highlight':
        built = buildEspressoHighlightSlide(meta);
        break;
      case 'editorial-ivory':
      case 'cobalt-blueprint':
      case 'terracotta-warm':
      case 'sage-minimal':
      case 'midnight-neon':
      case 'crimson-press':
        built = buildDesignerThemeSlide(meta, themeStyle);
        break;
      case 'monochrome-ink':
      default:
        built = buildMonochromeInkSlide(meta);
        break;
    }
  }

  const skipVerticalCenter = Boolean(meta.existingImage && (slide.layout === 'full-image' || slide.layout === 'image-text'));
  const centeredCore = skipVerticalCenter
    ? built
    : centerCoreContentVertically(built, width, buildHeight);

  return isTallCanvas
    ? expandCoreHeightToTallCanvas(centeredCore, width, canonicalCoreH, height)
    : centeredCore;
}

export function buildPaletteFromBrand(brand?: BrandSnapshot | null): LayoutPalette {
  if (!brand) {
    return {
      background: '#F7F7F5',
      surface: '#FFFFFF',
      textPrimary: '#111111',
      textSecondary: '#4A4A4A',
      accent: '#111111',
      ctaBackground: '#141414',
      ctaText: '#FFFFFF',
    };
  }
  return {
    background: brand.secondaryColor || '#FFFFFF',
    surface: '#FFFFFF',
    textPrimary: brand.primaryColor || '#1F2933',
    textSecondary: '#52606D',
    accent: brand.accentColor || '#2F5D50',
    ctaBackground: brand.primaryColor || '#1F2933',
    ctaText: '#FFFFFF',
  };
}

export function buildSlidesFromCanonical(
  canonicalSlides: CanonicalSlideInput[],
  options: {
    width: number;
    height: number;
    palette: LayoutPalette;
    headingFont: string;
    bodyFont: string;
    themeStyle?: CarouselThemeStyle;
    customPaletteOverride?: boolean;
    customVisualStyle?: CustomThemeVisualStyle;
    brandName?: string;
    authorName?: string;
    projectTitle?: string;
    deckBranding?: DeckBrandingConfig;
  }
): Slide[] {
  return canonicalSlides.map((c, idx) => {
    const bg = c.background || (c.layout === 'cta-closing' ? options.palette.ctaBackground : options.palette.background);
    const baseSlide: Slide = {
      id: c.id || createId('slide'),
      type: c.type,
      headline: c.headline,
      body: c.body,
      supportingText: c.supportingText,
      visualDirection: c.visualDirection,
      imagePrompt: c.imagePrompt,
      layout: c.layout,
      background: bg,
      backgroundGradientTo: c.backgroundGradientTo,
      backgroundGradientStops: c.backgroundGradientStops,
      elements: [],
    };
    baseSlide.elements = buildLayoutElements(baseSlide, {
      width: options.width,
      height: options.height,
      slideIndex: idx,
      totalSlides: canonicalSlides.length,
      palette: options.palette,
      headingFont: options.headingFont,
      bodyFont: options.bodyFont,
      themeStyle: options.themeStyle,
      customPaletteOverride: options.customPaletteOverride,
      customVisualStyle: options.customVisualStyle,
      brandName: options.brandName,
      authorName: options.authorName,
      projectTitle: options.projectTitle,
      deckBranding: options.deckBranding,
    });
    return baseSlide;
  });
}

export function applyLayoutToSlide(
  slide: Slide,
  nextLayout: LayoutId,
  options: {
    width: number;
    height: number;
    slideIndex: number;
    totalSlides: number;
    palette: LayoutPalette;
    headingFont: string;
    bodyFont: string;
    themeStyle?: CarouselThemeStyle;
    customPaletteOverride?: boolean;
    customVisualStyle?: CustomThemeVisualStyle;
    brandName?: string;
    authorName?: string;
    projectTitle?: string;
    deckBranding?: DeckBrandingConfig;
  }
): Slide {
  const headlineEls = slide.elements.filter((e): e is TextSlideElement => e.role === 'headline');
  const headlineText =
    headlineEls.length > 0 ? headlineEls.map((e) => e.text).join(' ') : slide.headline;
  const bodyEls = slide.elements
    .filter((e): e is TextSlideElement => e.role === 'body')
    .sort((a, b) => a.y - b.y);
  const bodyText =
    bodyEls.length > 0
      ? bodyEls.map((e) => e.text.replace(/^-\s*|^•\s*/, '')).join('\n')
      : slide.body;
  const supportEl = slide.elements.find((e): e is TextSlideElement => e.role === 'supporting');

  const mergedSlide: Slide = {
    ...slide,
    layout: nextLayout,
    headline: headlineText || slide.headline,
    body: bodyText || slide.body,
    supportingText: supportEl?.text ?? slide.supportingText,
  };

  mergedSlide.elements = buildLayoutElements(mergedSlide, options);
  return mergedSlide;
}
