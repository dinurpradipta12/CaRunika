import {
  callManagedAiProxy,
  getActiveScopeIds,
  parseResilientJson,
} from '@/services/ai/managedAiProxyClient';
import { selectBestPhotosForTopic } from '@/services/assets/assetVaultService';
import { db } from '@/services/storage/db';
import type { AssetVaultItem } from '@/types/assetVault';
import {
  STUDIO_PRESETS,
  type DeckWatermarkConfig,
  type ReferenceStyleToken,
  type StudioAspectRatio,
  type StudioDeck,
  type StudioPresetId,
  type StudioSlide,
} from '@/types/carouselStudio';
import type { UserUsageStatus } from '@/types/managedAi';
import { createId } from '@/utils/id';

export interface StudioBrandKit {
  refImages: string[];
  refStyleToken: ReferenceStyleToken | null;
  headingFontFamily: string;
  bodyFontFamily: string;
  customFontId: string | null;
  watermark: DeckWatermarkConfig | null;
  brandHandle: string;
  brandNotes: string;
  updatedAt: string;
}

const DEFAULT_STUDIO_BRAND_KIT: StudioBrandKit = {
  refImages: [],
  refStyleToken: null,
  headingFontFamily: 'Instrument Serif',
  bodyFontFamily: 'Plus Jakarta Sans',
  customFontId: null,
  watermark: null,
  brandHandle: '',
  brandNotes: '',
  updatedAt: '',
};

function getBrandKitPrefKey(): string {
  const { ownerId, workspaceId } = getActiveScopeIds();
  return `studio_brand_kit_v1:${ownerId}:${workspaceId}`;
}

export async function loadStudioBrandKit(): Promise<StudioBrandKit> {
  try {
    const rec = await db.preferences.get(getBrandKitPrefKey());
    if (!rec || !rec.value || typeof rec.value !== 'object') {
      return { ...DEFAULT_STUDIO_BRAND_KIT };
    }
    const raw = rec.value as Partial<StudioBrandKit>;
    return {
      ...DEFAULT_STUDIO_BRAND_KIT,
      ...raw,
      refImages: Array.isArray(raw.refImages) ? raw.refImages.slice(0, 5) : [],
    };
  } catch {
    return { ...DEFAULT_STUDIO_BRAND_KIT };
  }
}

export async function saveStudioBrandKit(kit: StudioBrandKit): Promise<void> {
  await db.preferences.put({
    key: getBrandKitPrefKey(),
    value: { ...kit, updatedAt: new Date().toISOString() },
  });
}

export function getStudioDimensions(ratio: StudioAspectRatio): { width: number; height: number } {
  return ratio === '1:1' ? { width: 1080, height: 1080 } : { width: 1080, height: 1350 };
}

export function getPresetMeta(presetId: StudioPresetId) {
  return STUDIO_PRESETS.find((p) => p.id === presetId) || STUDIO_PRESETS[0];
}

/**
 * Adds deterministic `data-cs-el="el-N"` IDs to editable elements inside slide HTML
 * so the Shadow DOM canvas supports direct click-to-edit, drag, and style mutation.
 */
export function ensureEditableComponentIds(html: string): string {
  if (typeof DOMParser === 'undefined') {
    let idx = 0;
    return html.replace(
      /<(h1|h2|h3|h4|p|span|img|div|blockquote|li|strong|em)(?![^>]*data-cs-el=)(\s|>)/gi,
      (_match, tag, tail) => `<${tag} data-cs-el="el-${idx++}"${tail}`
    );
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="cs-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('cs-root');
  if (!root) return html;

  let seq = 0;
  const used = new Set<string>();
  root.querySelectorAll('[data-cs-el]').forEach((el) => {
    const id = el.getAttribute('data-cs-el');
    if (id) used.add(id);
  });

  const nextId = () => {
    let candidate = `el-${seq++}`;
    while (used.has(candidate)) candidate = `el-${seq++}`;
    used.add(candidate);
    return candidate;
  };

  root
    .querySelectorAll('h1, h2, h3, h4, p, blockquote, li, img, [data-cs-box], .cs-badge, .cs-tag, .cs-card')
    .forEach((el) => {
      if (!el.getAttribute('data-cs-el')) {
        el.setAttribute('data-cs-el', nextId());
      }
    });

  return root.innerHTML;
}

export interface ElementTransformState {
  x: number;
  y: number;
  rotate: number;
  scale: number;
}

export function parseElementTransform(transform: string): ElementTransformState {
  const t = transform || '';
  const trMatch = t.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
  const rotMatch = t.match(/rotate\(([-\d.]+)deg\)/);
  const scMatch = t.match(/scale\(([-\d.]+)\)/);
  return {
    x: trMatch ? Number(trMatch[1]) || 0 : 0,
    y: trMatch ? Number(trMatch[2]) || 0 : 0,
    rotate: rotMatch ? Number(rotMatch[1]) || 0 : 0,
    scale: scMatch ? Math.max(0.1, Number(scMatch[1]) || 1) : 1,
  };
}

export function formatElementTransform(state: ElementTransformState): string {
  const x = Math.round(state.x);
  const y = Math.round(state.y);
  const r = Math.round(state.rotate);
  const s = Number(Math.max(0.15, Math.min(4, state.scale)).toFixed(3));
  return `translate(${x}px, ${y}px) rotate(${r}deg) scale(${s})`;
}

export function updateSlideElementStyle(
  html: string,
  elId: string,
  patch: Partial<{
    text: string;
    color: string;
    fontFamily: string;
    fontSize: string;
    fontWeight: string;
    fontStyle: string;
    textDecoration: string;
    textTransform: string;
    textAlign: string;
    lineHeight: string;
    letterSpacing: string;
    textShadow: string;
    opacity: string;
    borderRadius: string;
    backgroundColor: string;
    width: string;
    transform: string;
    x: number;
    y: number;
    rotate: number;
    scale: number;
    src: string;
    assetId: string;
  }>
): string {
  if (typeof DOMParser === 'undefined') return html;
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="cs-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('cs-root');
  const target = root?.querySelector(`[data-cs-el="${elId}"]`) as HTMLElement | null;
  if (!root || !target) return html;

  if (patch.text !== undefined && target.tagName !== 'IMG') {
    target.textContent = patch.text;
  }
  if (patch.src !== undefined && target.tagName === 'IMG') {
    target.setAttribute('src', patch.src);
  }
  if (patch.assetId !== undefined && target.tagName === 'IMG') {
    target.setAttribute('data-asset-id', patch.assetId);
  }
  if (patch.color !== undefined) {
    const isOrnament =
      target.getAttribute('data-cs-ornament') === 'true' || target.tagName.toLowerCase() === 'svg';
    if (isOrnament) {
      target.querySelectorAll('path, ellipse, circle, rect, line, polyline, polygon').forEach((shape) => {
        const stroke = shape.getAttribute('stroke');
        const fill = shape.getAttribute('fill');
        if (stroke && stroke !== 'none') shape.setAttribute('stroke', patch.color!);
        if (fill && fill !== 'none') shape.setAttribute('fill', patch.color!);
      });
    } else {
      target.style.color = patch.color;
    }
  }
  if (patch.fontFamily !== undefined) target.style.fontFamily = patch.fontFamily;
  if (patch.fontSize !== undefined) target.style.fontSize = patch.fontSize;
  if (patch.fontWeight !== undefined) target.style.fontWeight = patch.fontWeight;
  if (patch.fontStyle !== undefined) target.style.fontStyle = patch.fontStyle;
  if (patch.textDecoration !== undefined) target.style.textDecoration = patch.textDecoration;
  if (patch.textTransform !== undefined) target.style.textTransform = patch.textTransform;
  if (patch.textAlign !== undefined) target.style.textAlign = patch.textAlign;
  if (patch.lineHeight !== undefined) target.style.lineHeight = patch.lineHeight;
  if (patch.letterSpacing !== undefined) target.style.letterSpacing = patch.letterSpacing;
  if (patch.textShadow !== undefined) target.style.textShadow = patch.textShadow;
  if (patch.opacity !== undefined) target.style.opacity = patch.opacity;
  if (patch.borderRadius !== undefined) target.style.borderRadius = patch.borderRadius;
  if (patch.backgroundColor !== undefined) target.style.backgroundColor = patch.backgroundColor;
  if (patch.width !== undefined) target.style.width = patch.width;
  if (patch.transform !== undefined) {
    target.style.transform = patch.transform;
  } else if (
    patch.x !== undefined ||
    patch.y !== undefined ||
    patch.rotate !== undefined ||
    patch.scale !== undefined
  ) {
    const cur = parseElementTransform(target.style.transform);
    target.style.transform = formatElementTransform({
      x: patch.x ?? cur.x,
      y: patch.y ?? cur.y,
      rotate: patch.rotate ?? cur.rotate,
      scale: patch.scale ?? cur.scale,
    });
  }

  return root.innerHTML;
}

export function readSlideElementProps(html: string, elId: string): {
  tagName: string;
  text: string;
  color: string;
  backgroundColor: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: string;
  fontStyle: string;
  textDecoration: string;
  textTransform: string;
  textAlign: string;
  lineHeight: number;
  letterSpacing: number;
  textShadow: string;
  opacity: number;
  borderRadius: number;
  width: number;
  x: number;
  y: number;
  rotate: number;
  scale: number;
  transform: string;
  isImage: boolean;
  isOrnament: boolean;
  locked: boolean;
} | null {
  if (typeof DOMParser === 'undefined') return null;
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="cs-root">${html}</div>`, 'text/html');
  const target = doc.querySelector(`[data-cs-el="${elId}"]`) as HTMLElement | null;
  if (!target) return null;

  const isOrnament =
    target.getAttribute('data-cs-ornament') === 'true' || target.tagName.toLowerCase() === 'svg';
  let ornamentColor = '';
  if (isOrnament) {
    const firstShape = target.querySelector('path, ellipse, circle, rect, line, polyline, polygon');
    if (firstShape) {
      const stroke = firstShape.getAttribute('stroke');
      const fill = firstShape.getAttribute('fill');
      ornamentColor = stroke && stroke !== 'none' ? stroke : fill && fill !== 'none' ? fill : '';
    }
  }

  const fontSizeMatch = (target.style.fontSize || '').match(/(\d+(?:\.\d+)?)/);
  const radiusMatch = (target.style.borderRadius || '').match(/(\d+(?:\.\d+)?)/);
  const lineHeightMatch = (target.style.lineHeight || '').match(/(\d+(?:\.\d+)?)/);
  const letterSpacingMatch = (target.style.letterSpacing || '').match(/(-?\d+(?:\.\d+)?)/);
  const widthMatch = (target.style.width || '').match(/(\d+(?:\.\d+)?)/);
  const opacityVal = target.style.opacity ? Number(target.style.opacity) : 1;
  const tr = parseElementTransform(target.style.transform || '');

  return {
    tagName: target.tagName.toLowerCase(),
    text: isOrnament ? '' : target.textContent || '',
    color: isOrnament ? ornamentColor : target.style.color || '',
    backgroundColor: target.style.backgroundColor || '',
    fontFamily: (target.style.fontFamily || '').replace(/['"]/g, '').split(',')[0].trim(),
    fontSize: fontSizeMatch ? Number(fontSizeMatch[1]) : target.tagName === 'H1' ? 68 : 34,
    fontWeight: target.style.fontWeight || '',
    fontStyle: target.style.fontStyle || 'normal',
    textDecoration: target.style.textDecoration || 'none',
    textTransform: target.style.textTransform || 'none',
    textAlign: target.style.textAlign || 'center',
    lineHeight: lineHeightMatch ? Number(lineHeightMatch[1]) : target.tagName === 'H1' ? 1.14 : 1.4,
    letterSpacing: letterSpacingMatch ? Number(letterSpacingMatch[1]) : 0,
    textShadow: target.style.textShadow || 'none',
    opacity: Number.isFinite(opacityVal) ? opacityVal : 1,
    borderRadius: radiusMatch ? Number(radiusMatch[1]) : 0,
    width: widthMatch ? Number(widthMatch[1]) : 0,
    x: tr.x,
    y: tr.y,
    rotate: tr.rotate,
    scale: tr.scale,
    transform: target.style.transform || '',
    isImage: target.tagName === 'IMG',
    isOrnament,
    locked: target.getAttribute('data-cs-locked') === 'true',
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildDeterministicSlideHtmlCss(opts: {
  role: 'cover' | 'content' | 'cta';
  index: number;
  total: number;
  headline: string;
  subheadline: string;
  body: string;
  tag: string;
  bgColor: string;
  surfaceColor: string;
  accentColor: string;
  textColor: string;
  mutedColor: string;
  headingFont: string;
  bodyFont: string;
  photoPlaceholder?: string;
  photoAssetId?: string;
  presetId: StudioPresetId;
  brandHandle?: string;
  hasWatermarkLogo?: boolean;
  referenceStyle?: ReferenceStyleToken | null;
  highlightPhrase?: string;
}): { html: string; css: string } {
  const numLabel = `${String(opts.index + 1).padStart(2, '0')} / ${String(opts.total).padStart(2, '0')}`;
  const isScrapbook = opts.presetId === 'scrapbook-collage';
  const refStyle = opts.referenceStyle;
  const isPhotoOverlay = Boolean(refStyle?.photoBackgroundOverlay && opts.photoPlaceholder);
  const isCentered = refStyle?.textAlignment === 'center' || isPhotoOverlay;
  const accentDeco = refStyle?.accentDecoration || 'none';
  const headerCenter = refStyle?.headerPosition === 'top-center' || isPhotoOverlay;
  const overlayAlpha = Math.min(0.68, Math.max(0.3, refStyle?.overlayStrength ?? 0.5));

  const renderDecoratedHeadline = (headline: string): string => {
    const safeFull = escapeHtml(headline);
    const phrase = (opts.highlightPhrase || '').trim();
    if (accentDeco !== 'circle' && accentDeco !== 'underline') return safeFull;
    const words = headline.trim().split(/\s+/);
    const targetPhrase = phrase && headline.toLowerCase().includes(phrase.toLowerCase())
      ? phrase
      : words.length >= 2
        ? words.slice(-2).join(' ')
        : headline;
    const escapedTarget = escapeHtml(targetPhrase);
    if (!safeFull.includes(escapedTarget)) return safeFull;

    if (accentDeco === 'circle') {
      const circled = `<span class="cs-circle-wrap">${escapedTarget}<svg class="cs-circle-svg" viewBox="0 0 260 92" preserveAspectRatio="none" aria-hidden="true"><path d="M18 52 C14 22, 72 8, 138 11 C206 14, 248 29, 245 50 C242 74, 186 84, 118 82 C52 80, 12 68, 22 44" fill="none" stroke="${opts.accentColor}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M28 40 C38 18, 92 12, 152 15 C212 18, 244 33, 238 54 C232 72, 174 80, 108 77" fill="none" stroke="${opts.accentColor}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.82"/></svg></span>`;
      return safeFull.replace(escapedTarget, circled);
    }
    return safeFull.replace(
      escapedTarget,
      `<span class="cs-underline-accent">${escapedTarget}</span>`
    );
  };

  if (isPhotoOverlay && opts.photoPlaceholder) {
    const sparkleSvg =
      accentDeco === 'circle' || accentDeco === 'sparkles'
        ? `<div class="cs-sparkle cs-sparkle-1" data-cs-el="el-sparkle-1" data-cs-ornament="true" data-cs-label="Sparkle Kiri Atas" style="pointer-events:auto;cursor:pointer;"><svg viewBox="0 0 24 24" style="width:100%;height:100%;display:block;" aria-hidden="true"><path d="M12 0L14.5 9.5L24 12L14.5 14.5L12 24L9.5 14.5L0 12L9.5 9.5L12 0Z" fill="#ffffff"/></svg></div>
           <div class="cs-sparkle cs-sparkle-2" data-cs-el="el-sparkle-2" data-cs-ornament="true" data-cs-label="Sparkle Kanan" style="pointer-events:auto;cursor:pointer;"><svg viewBox="0 0 24 24" style="width:100%;height:100%;display:block;" aria-hidden="true"><path d="M12 0L14.5 9.5L24 12L14.5 14.5L12 24L9.5 14.5L0 12L9.5 9.5L12 0Z" fill="#ffffff"/></svg></div>
           <div class="cs-sparkle cs-sparkle-3" data-cs-el="el-sparkle-3" data-cs-ornament="true" data-cs-label="Sparkle Kiri Bawah" style="pointer-events:auto;cursor:pointer;"><svg viewBox="0 0 24 24" style="width:100%;height:100%;display:block;" aria-hidden="true"><path d="M12 0L14.5 9.5L24 12L14.5 14.5L12 24L9.5 14.5L0 12L9.5 9.5L12 0Z" fill="#ffffff"/></svg></div>
           <div class="cs-sparkle cs-sparkle-4" data-cs-el="el-sparkle-4" data-cs-ornament="true" data-cs-label="Sparkle Kanan Bawah" style="pointer-events:auto;cursor:pointer;"><svg viewBox="0 0 24 24" style="width:100%;height:100%;display:block;" aria-hidden="true"><path d="M12 0L14.5 9.5L24 12L14.5 14.5L12 24L9.5 14.5L0 12L9.5 9.5L12 0Z" fill="#ffffff"/></svg></div>`
        : '';

    const circleOrnament =
      accentDeco === 'circle'
        ? `<div class="cs-ornament-circle" data-cs-el="el-circle" data-cs-ornament="true" data-cs-label="Ornamen Lingkaran" style="position:absolute;left:16%;bottom:-10px;width:68%;height:118px;transform:translate(0px, 0px);z-index:4;pointer-events:auto;cursor:pointer;">
             <svg viewBox="0 0 260 92" preserveAspectRatio="none" style="width:100%;height:100%;display:block;overflow:visible;" aria-hidden="true">
               <path d="M18 52 C14 22, 72 8, 138 11 C206 14, 248 29, 245 50 C242 74, 186 84, 118 82 C52 80, 12 68, 22 44" fill="none" stroke="${opts.accentColor}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
               <path d="M28 40 C38 18, 92 12, 152 15 C212 18, 244 33, 238 54 C232 72, 174 80, 108 77" fill="none" stroke="${opts.accentColor}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.82"/>
             </svg>
           </div>`
        : '';

    const brandLabel = opts.brandHandle?.trim() || opts.tag || '';
    const topBrandMarkup = opts.hasWatermarkLogo
      ? `<div class="cs-brand-spacer" style="height:76px"></div>`
      : brandLabel
        ? `<div class="cs-brand-top" data-cs-el="el-brand">${escapeHtml(brandLabel)}</div>`
        : `<div class="cs-brand-spacer" style="height:76px"></div>`;

    const css = `
      .cs-canvas {
        position: relative;
        width: 100%;
        height: 100%;
        box-sizing: border-box;
        padding: 80px 72px 72px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        align-items: center;
        text-align: center;
        background: ${opts.bgColor};
        color: ${opts.textColor};
        font-family: '${opts.bodyFont}', 'Plus Jakarta Sans', system-ui, sans-serif;
        overflow: hidden;
      }
      .cs-bg-photo {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        z-index: 0;
        filter: brightness(${(1 - overlayAlpha * 0.35).toFixed(2)}) contrast(1.04);
      }
      .cs-bg-scrim {
        position: absolute;
        inset: 0;
        background: radial-gradient(circle at 50% 48%, rgba(0,0,0,${(overlayAlpha * 0.34).toFixed(2)}) 0%, rgba(0,0,0,${overlayAlpha.toFixed(2)}) 100%);
        z-index: 1;
      }
      .cs-brand-top {
        position: relative;
        z-index: 3;
        font-family: '${opts.headingFont}', 'Instrument Serif', Georgia, serif;
        font-size: 28px;
        font-weight: 600;
        color: ${opts.textColor};
        opacity: 0.92;
        letter-spacing: 0.02em;
      }
      .cs-brand-spacer {
        position: relative;
        z-index: 3;
        flex-shrink: 0;
      }
      .cs-main {
        position: relative;
        z-index: 3;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 22px;
        max-width: 900px;
        margin: auto 0;
        padding-top: 32px;
      }
      .cs-title-block {
        position: relative;
        display: inline-block;
        max-width: 900px;
      }
      .cs-sub {
        margin: 0;
        font-size: 30px;
        line-height: 1.4;
        color: ${opts.textColor};
        opacity: 0.94;
        font-weight: 500;
        max-width: 780px;
      }
      .cs-title {
        margin: 0;
        font-family: '${opts.headingFont}', 'Instrument Serif', Georgia, serif;
        font-size: ${opts.role === 'cover' ? '96px' : '78px'};
        line-height: 1.14;
        color: ${opts.textColor};
        text-shadow: 0 6px 26px rgba(0,0,0,0.45);
        word-break: break-word;
      }
      .cs-circle-wrap {
        position: relative;
        display: inline-block;
        padding: 0 22px;
        z-index: 1;
      }
      .cs-circle-svg {
        position: absolute;
        left: -14px;
        right: -14px;
        top: -10px;
        bottom: -10px;
        width: calc(100% + 28px);
        height: calc(100% + 20px);
        pointer-events: none;
        z-index: -1;
      }
      .cs-underline-accent {
        border-bottom: 8px solid ${opts.accentColor};
        padding-bottom: 4px;
      }
      .cs-body {
        margin: 0;
        font-size: 29px;
        line-height: 1.48;
        color: ${opts.textColor};
        opacity: 0.92;
        max-width: 780px;
      }
      .cs-sparkle {
        position: absolute;
        opacity: 0.94;
        z-index: 5;
        pointer-events: auto;
        cursor: pointer;
        filter: drop-shadow(0 2px 8px rgba(0,0,0,0.35));
      }
      .cs-sparkle-1 { top: -8px; left: -28px; width: 22px; height: 22px; }
      .cs-sparkle-2 { top: 44%; right: -30px; width: 26px; height: 26px; }
      .cs-sparkle-3 { bottom: -6px; left: -16px; width: 18px; height: 18px; }
      .cs-sparkle-4 { bottom: -14px; right: 12px; width: 20px; height: 20px; }
    `;

    const rawHtml = `
      <div class="cs-canvas">
        <img class="cs-bg-photo" src="${opts.photoPlaceholder}" ${opts.photoAssetId ? `data-asset-id="${opts.photoAssetId}"` : ''} alt="Background visual" data-cs-el="el-bg" />
        <div class="cs-bg-scrim"></div>
        ${topBrandMarkup}
        <div class="cs-main">
          ${opts.subheadline ? `<p class="cs-sub" data-cs-el="el-sub">${escapeHtml(opts.subheadline)}</p>` : ''}
          <div class="cs-title-block">
            ${sparkleSvg}
            ${circleOrnament}
            <h1 class="cs-title" data-cs-title="true" data-cs-el="el-title" style="position:relative;z-index:3;">${escapeHtml(opts.headline)}</h1>
          </div>
          ${opts.body ? `<p class="cs-body" data-cs-el="el-body">${escapeHtml(opts.body)}</p>` : ''}
        </div>
        <div style="height:28px"></div>
      </div>
    `;

    return {
      html: ensureEditableComponentIds(rawHtml),
      css,
    };
  }

  const photoBlock = opts.photoPlaceholder
    ? `<div class="cs-photo-wrap ${isScrapbook ? 'cs-polaroid' : ''}">
         <img src="${opts.photoPlaceholder}" ${opts.photoAssetId ? `data-asset-id="${opts.photoAssetId}"` : ''} alt="Slide visual" class="cs-photo" />
       </div>`
    : '';

  const css = `
    .cs-canvas {
      position: relative;
      width: 100%;
      height: 100%;
      box-sizing: border-box;
      padding: 76px 72px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      text-align: ${isCentered ? 'center' : 'left'};
      background: ${opts.bgColor};
      color: ${opts.textColor};
      font-family: '${opts.bodyFont}', 'Plus Jakarta Sans', system-ui, sans-serif;
      overflow: hidden;
    }
    .cs-topbar {
      display: flex;
      align-items: center;
      justify-content: ${headerCenter ? 'center' : 'space-between'};
      gap: 16px;
      z-index: 2;
    }
    .cs-tag {
      display: inline-block;
      padding: 10px 22px;
      border-radius: 999px;
      background: ${opts.accentColor};
      color: #ffffff;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .cs-num {
      font-size: 22px;
      font-weight: 600;
      color: ${opts.mutedColor};
      letter-spacing: 0.08em;
    }
    .cs-main {
      display: flex;
      flex-direction: column;
      align-items: ${isCentered ? 'center' : 'stretch'};
      gap: 28px;
      margin: auto 0;
      z-index: 2;
    }
    .cs-title {
      margin: 0;
      font-family: '${opts.headingFont}', 'Instrument Serif', Georgia, serif;
      font-size: ${opts.role === 'cover' ? '92px' : '68px'};
      line-height: 1.08;
      letter-spacing: -0.025em;
      color: ${opts.textColor};
      word-break: break-word;
    }
    .cs-circle-wrap {
      position: relative;
      display: inline-block;
      padding: 0 14px;
    }
    .cs-circle-svg {
      position: absolute;
      left: -8px;
      right: -8px;
      top: -6px;
      bottom: -6px;
      width: calc(100% + 16px);
      height: calc(100% + 12px);
      pointer-events: none;
    }
    .cs-underline-accent {
      border-bottom: 7px solid ${opts.accentColor};
    }
    .cs-sub {
      margin: 0;
      font-size: 34px;
      line-height: 1.38;
      color: ${opts.accentColor};
      font-weight: 600;
    }
    .cs-body-card {
      background: ${opts.surfaceColor};
      border: 2px solid rgba(128,128,128,0.16);
      border-radius: 28px;
      padding: 36px 40px;
      box-shadow: 0 18px 40px rgba(0,0,0,0.06);
    }
    .cs-body {
      margin: 0;
      font-size: 32px;
      line-height: 1.52;
      color: ${opts.textColor};
    }
    .cs-photo-wrap {
      width: 100%;
      height: ${opts.role === 'cover' ? '420px' : '340px'};
      border-radius: 28px;
      overflow: hidden;
      border: 2px solid rgba(128,128,128,0.15);
      box-shadow: 0 18px 38px rgba(0,0,0,0.12);
    }
    .cs-polaroid {
      padding: 16px 16px 40px 16px;
      background: #fffdf8;
      border-radius: 10px;
      transform: rotate(-1.5deg);
    }
    .cs-photo {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .cs-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-top: 2px solid rgba(128,128,128,0.18);
      padding-top: 24px;
      font-size: 22px;
      color: ${opts.mutedColor};
      z-index: 2;
    }
    .cs-accent-bar {
      width: 96px;
      height: 8px;
      border-radius: 999px;
      background: ${opts.accentColor};
    }
  `;

  const bodyBlock =
    opts.role === 'cover'
      ? opts.subheadline
        ? `<p class="cs-sub" data-cs-el="el-sub">${escapeHtml(opts.subheadline)}</p>`
        : ''
      : `${opts.subheadline ? `<p class="cs-sub" data-cs-el="el-sub">${escapeHtml(opts.subheadline)}</p>` : ''}
         ${opts.body ? `<div class="cs-body-card" data-cs-box="true"><p class="cs-body" data-cs-el="el-body">${escapeHtml(opts.body)}</p></div>` : ''}`;

  const rawHtml = `
    <div class="cs-canvas">
      <div class="cs-topbar">
        <span class="cs-tag" data-cs-el="el-tag">${escapeHtml(opts.tag || (opts.role === 'cta' ? 'Langkah Selanjutnya' : 'Insight'))}</span>
        ${headerCenter ? '' : `<span class="cs-num" data-cs-el="el-num">${numLabel}</span>`}
      </div>
      <div class="cs-main">
        <div class="cs-accent-bar"></div>
        <h1 class="cs-title" data-cs-title="true" data-cs-el="el-title">${renderDecoratedHeadline(opts.headline)}</h1>
        ${bodyBlock}
        ${photoBlock}
      </div>
      <div class="cs-footer">
        <span data-cs-el="el-foot-l">${
          opts.brandHandle?.trim()
            ? escapeHtml(opts.brandHandle.trim())
            : opts.role === 'cta'
              ? 'Simpan untuk referensi'
              : 'Geser ke slide berikutnya →'
        }</span>
        <span data-cs-el="el-foot-r">${opts.index + 1}/${opts.total}</span>
      </div>
    </div>
  `;

  return {
    html: ensureEditableComponentIds(rawHtml),
    css,
  };
}

async function compressImageDataUrlForVision(dataUrl: string, maxEdge = 768): Promise<string> {
  if (typeof document === 'undefined') return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || 800;
      const h = img.naturalHeight || 800;
      const scale = Math.min(1, maxEdge / Math.max(w, h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Extracts precise visual design tokens from 1–5 reference carousel images.
 */
export async function analyzeReferenceStyle(
  imageDataUrls: string[],
  notes?: string,
  signal?: AbortSignal
): Promise<{
  token: ReferenceStyleToken;
  usage: UserUsageStatus;
  usedLocalFallback: boolean;
  proxyError?: string;
}> {
  const compressed = await Promise.all(
    imageDataUrls.slice(0, 5).map((u) => compressImageDataUrlForVision(u, 768))
  );

  const systemPrompt = [
    'Kamu adalah Design Systems Director & Art Director senior.',
    'Analisa seluruh gambar referensi carousel secara visual dan kembalikan HANYA 1 JSON object valid tanpa markdown.',
    'Deteksi dengan tepat apakah desain memakai foto full-bleed gelap sebagai background, perataan teks tengah/kiri, warna aksen lingkaran/coretan tangan/sparkles, posisi logo/signature, serta warna hex sebenarnya dari gambar.',
  ].join('\n');

  const prompt = [
    `Ekstrak token desain exact (Style Clone 99%) dari gambar referensi ini.`,
    notes?.trim() ? `Catatan user: ${notes.trim()}` : '',
    `Kembalikan JSON dengan keys:
{
  "styleName": "nama gaya singkat yang menggambarkan visual asli",
  "bgColor": "#hex warna background dominan sebenarnya (mis. gelap #12100E jika gelap)",
  "surfaceColor": "#hex warna card/permukaan",
  "accentColor": "#hex warna aksen paling menonjol (mis. merah lingkaran #E62E3D)",
  "textColor": "#hex warna teks utama (mis. putih #FFFFFF pada latar gelap)",
  "mutedColor": "#hex warna teks sekunder",
  "headingFontHint": "nama Google Font paling mirip karakter judul (mis. Shantell Sans, Caveat, Montserrat, Playfair Display)",
  "bodyFontHint": "nama Google Font paling mirip isi (mis. Poppins, Plus Jakarta Sans, Inter)",
  "coverLayout": "deskripsi struktur layout cover",
  "contentLayout": "deskripsi struktur layout isi",
  "ctaLayout": "deskripsi layout penutup",
  "badgeStyle": "deskripsi badge/signature/numbering",
  "photoTreatment": "full-bleed dark overlay / polaroid / rounded / tanpa foto",
  "borderShadow": "border & shadow rule",
  "photoBackgroundOverlay": true atau false,
  "textAlignment": "center" atau "left",
  "accentDecoration": "circle" | "sparkles" | "pill" | "underline" | "none",
  "headerPosition": "top-center" | "top-left",
  "overlayStrength": angka 0.3 sampai 0.8,
  "antiSlopRules": ["rule 1", "rule 2"],
  "rawSummary": "ringkasan 2 kalimat gaya visual yang benar-benar terlihat di gambar"
}`,
  ]
    .filter(Boolean)
    .join('\n');

  const res = await callManagedAiProxy({
    action: 'reference_analyze',
    agentRole: 'designer',
    systemPrompt,
    prompt,
    imageDataUrls: compressed,
    signal,
  });

  const parsed = res.text ? parseResilientJson<Partial<ReferenceStyleToken>>(res.text) : null;
  const fallback: ReferenceStyleToken = {
    styleName: notes?.trim() ? 'Cloned Custom Reference' : 'Editorial High-Contrast',
    bgColor: '#FAF8F4',
    surfaceColor: '#FFFFFF',
    accentColor: '#245245',
    textColor: '#18181B',
    mutedColor: '#52525B',
    headingFontHint: 'Instrument Serif',
    bodyFontHint: 'Plus Jakarta Sans',
    coverLayout: 'Headline besar di tengah-kiri dengan aksen badge kategori di atas dan foto fokus di bawah.',
    contentLayout: 'Header ringkas + card isi bersih dengan jarak napas lega dan hirarki kontras kuat.',
    ctaLayout: 'Pernyataan penutup reflektif dengan tombol aksi halus dan ruang kosong seimbang.',
    badgeStyle: 'Pill rounded uppercase kecil warna aksen.',
    photoTreatment: 'Rounded 28px dengan subtle shadow lembut.',
    borderShadow: 'Border halus 2px opacity 16%, shadow difus lembut.',
    photoBackgroundOverlay: false,
    textAlignment: 'left',
    accentDecoration: 'none',
    headerPosition: 'top-left',
    overlayStrength: 0.55,
    antiSlopRules: [
      'Kontras teks terhadap background minimal 4.5:1.',
      'Tidak ada teks yang keluar dari batas aman 72px.',
    ],
    rawSummary:
      'Token cadangan lokal (AI Vision belum tersambung — deploy Edge Function ai-carousel-proxy agar gambar benar-benar dianalisa AI).',
    analyzedAt: new Date().toISOString(),
  };

  const token: ReferenceStyleToken = {
    ...fallback,
    ...(parsed || {}),
    antiSlopRules:
      Array.isArray(parsed?.antiSlopRules) && parsed.antiSlopRules.length > 0
        ? parsed.antiSlopRules.map(String)
        : fallback.antiSlopRules,
    analyzedAt: new Date().toISOString(),
  };

  return {
    token,
    usage: res.usage,
    usedLocalFallback: res.usedLocalFallback || !parsed,
    proxyError: res.proxyError,
  };
}

export interface GenerateStudioCarouselParams {
  topicOrScript: string;
  slideCount: number;
  aspectRatio: StudioAspectRatio;
  presetId: StudioPresetId;
  headingFontFamily?: string;
  bodyFontFamily?: string;
  customFontId?: string | null;
  referenceStyle?: ReferenceStyleToken | null;
  watermark?: DeckWatermarkConfig | null;
  brandHandle?: string;
  brandNotes?: string;
  vaultItems?: AssetVaultItem[];
  selectedAssetIds?: string[];
  excludeAssetIds?: Set<string>;
  customTitle?: string;
  signal?: AbortSignal;
  isAutoPilotItem?: boolean;
}

/**
 * Shared Carousel Studio + AI Auto Pilot Designer engine.
 * Calls `ai-carousel-proxy` via `managedAiProxyClient` and produces Shadow DOM HTML+CSS slides.
 */
export async function generateCarouselWithAi(
  params: GenerateStudioCarouselParams
): Promise<{
  deck: StudioDeck;
  usage: UserUsageStatus;
  usedAssetIds: string[];
  usedLocalFallback: boolean;
  proxyError?: string;
}> {
  const { ownerId, workspaceId } = getActiveScopeIds();
  const preset = getPresetMeta(params.presetId);
  const style = params.referenceStyle;
  const count = Math.min(10, Math.max(3, Math.round(params.slideCount || 5)));

  const bgColor = style?.bgColor || preset.bgColor;
  const surfaceColor = style?.surfaceColor || preset.surfaceColor;
  const accentColor = style?.accentColor || preset.accentColor;
  const textColor = style?.textColor || preset.textColor;
  const mutedColor = style?.mutedColor || preset.mutedColor;
  const headingFont = params.headingFontFamily || style?.headingFontHint || 'Instrument Serif';
  const bodyFont = params.bodyFontFamily || style?.bodyFontHint || 'Plus Jakarta Sans';

  // Pick non-repeating photos from Asset Vault
  const explicitAssets = (params.vaultItems || []).filter(
    (item) =>
      params.selectedAssetIds &&
      params.selectedAssetIds.length > 0 &&
      params.selectedAssetIds.includes(item.id)
  );
  const pickedPhotos =
    explicitAssets.length > 0
      ? explicitAssets.slice(0, count)
      : selectBestPhotosForTopic(
          params.vaultItems || [],
          params.topicOrScript,
          count,
          params.excludeAssetIds
        );

  const photoPlaceholders = pickedPhotos.map((_, idx) => `{{PHOTO_${idx}}}`);

  const systemPrompt = [
    'Kamu adalah Carousel Art Director & Copywriter senior berbahasa Indonesia.',
    'Tulis copy manusiawi yang tajam, mengalir, bebas klise AI ("Di era digital...", "Mari kita bedah...", "Bukan cuma X tapi Y").',
    'Kembalikan HANYA 1 JSON object valid tanpa markdown fence.',
  ].join('\n');

  const prompt = [
    `Buat ${count} slide carousel rasio ${params.aspectRatio} (${params.aspectRatio === '1:1' ? '1080x1080' : '1080x1350'}).`,
    `Topik / Script sumber:\n${params.topicOrScript}`,
    `Gaya Visual: ${style ? `CLONE REFERENSI "${style.styleName}"` : preset.label}`,
    `Palet warna: bg=${bgColor}, surface=${surfaceColor}, accent=${accentColor}, text=${textColor}, muted=${mutedColor}`,
    `Font: heading="${headingFont}", body="${bodyFont}"`,
    photoPlaceholders.length > 0
      ? `Placeholder foto tersedia (gunakan src="{{PHOTO_0}}" dst bila relevan): ${photoPlaceholders.join(', ')}`
      : 'Tidak ada foto lokal — fokus pada komposisi tipografi editorial kuat.',
    style
      ? `Aturan Style Clone:\n- Cover: ${style.coverLayout}\n- Content: ${style.contentLayout}\n- CTA: ${style.ctaLayout}\n- Badge: ${style.badgeStyle}\n- Foto: ${style.photoTreatment}`
      : '',
    params.brandHandle?.trim() ? `Identitas / Handle Brand: ${params.brandHandle.trim()}` : '',
    params.brandNotes?.trim() ? `Acuan Brand / Catatan Gaya User:\n${params.brandNotes.trim()}` : '',
    `Kembalikan JSON:
{
  "title": "judul singkat deck",
  "caption": "caption siap posting yang natural + CTA ringan",
  "slides": [
    {
      "role": "cover | content | cta",
      "tag": "label pendek 1-2 kata",
      "headline": "judul slide tajam",
      "highlightPhrase": "1-3 kata penting di dalam headline yang diberi sorotan/lingkaran aksen",
      "subheadline": "subjudul opsional",
      "body": "penjelasan mendalam 40-80 kata (kosongkan di cover bila cukup headline)",
      "caption": "catatan ringkas slide"
    }
  ]
}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const res = await callManagedAiProxy({
    action: 'carousel_generate',
    isCarouselGenerate: true,
    agentRole: 'designer',
    systemPrompt,
    prompt,
    signal: params.signal,
  });

  type AiSlideDraft = {
    role?: 'cover' | 'content' | 'cta';
    tag?: string;
    headline?: string;
    highlightPhrase?: string;
    subheadline?: string;
    body?: string;
    caption?: string;
  };
  const parsed = res.text
    ? parseResilientJson<{ title?: string; caption?: string; slides?: AiSlideDraft[] }>(res.text)
    : null;

  const cleanTopic = params.topicOrScript.trim().split('\n')[0].slice(0, 90) || 'Carousel Baru';
  const rawSlides: AiSlideDraft[] =
    parsed?.slides && parsed.slides.length >= 2
      ? parsed.slides.slice(0, count)
      : Array.from({ length: count }, (_, idx) => {
          if (idx === 0) {
            return {
              role: 'cover',
              tag: preset.label,
              headline: cleanTopic,
              subheadline: 'Ringkasan praktis yang bisa langsung kamu pakai tanpa muter-muter.',
              body: '',
              caption: '',
            };
          }
          if (idx === count - 1) {
            return {
              role: 'cta',
              tag: 'Rangkuman',
              headline: 'Mulai dari satu perubahan paling kecil minggu ini',
              subheadline: 'Simpan slide ini supaya gampang dicek ulang pas eksekusi.',
              body: 'Bagian mana yang paling sering bikin timmu tersendat? Tulis di kolom komentar.',
              caption: '',
            };
          }
          return {
            role: 'content',
            tag: `Poin ${idx}`,
            headline: `Langkah penting #${idx} untuk ${cleanTopic.slice(0, 40)}`,
            subheadline: '',
            body: `Fokuskan eksekusi pada satu keputusan spesifik yang langsung dirasakan audiens. Hindari penjelasan mengambang—tunjukkan konteks nyata, dampak langsung, dan contoh kecil yang mudah ditiru hari ini.`,
            caption: '',
          };
        });

  const usedAssetIds: string[] = [];
  const slides: StudioSlide[] = rawSlides.map((s, idx) => {
    const role: 'cover' | 'content' | 'cta' =
      s.role === 'cover' || s.role === 'cta' || s.role === 'content'
        ? s.role
        : idx === 0
          ? 'cover'
          : idx === rawSlides.length - 1
            ? 'cta'
            : 'content';
    const picked = pickedPhotos[idx % pickedPhotos.length];
    const isPhotoOverlayStyle = Boolean(params.referenceStyle?.photoBackgroundOverlay);
    const shouldShowPhoto = Boolean(
      picked && (isPhotoOverlayStyle || role === 'cover' || idx % 2 === 1)
    );
    if (shouldShowPhoto && picked && !usedAssetIds.includes(picked.id)) {
      usedAssetIds.push(picked.id);
    }

    const built = buildDeterministicSlideHtmlCss({
      role,
      index: idx,
      total: rawSlides.length,
      headline: String(s.headline || cleanTopic),
      subheadline: String(s.subheadline || ''),
      body: String(s.body || ''),
      tag: String(s.tag || (role === 'cta' ? 'Penutup' : 'Insight')),
      bgColor,
      surfaceColor,
      accentColor,
      textColor,
      mutedColor,
      headingFont,
      bodyFont,
      photoPlaceholder: shouldShowPhoto && picked ? `vault://${picked.id}` : undefined,
      photoAssetId: shouldShowPhoto && picked ? picked.id : undefined,
      presetId: params.presetId,
      brandHandle: params.brandHandle,
      hasWatermarkLogo: Boolean(params.watermark?.enabled && params.watermark?.imageDataUrl),
      referenceStyle: params.referenceStyle,
      highlightPhrase: s.highlightPhrase,
    });

    return {
      id: createId('sslide'),
      index: idx,
      role,
      html: built.html,
      css: built.css,
      headline: String(s.headline || cleanTopic),
      subheadline: String(s.subheadline || ''),
      body: String(s.body || ''),
      tag: String(s.tag || ''),
      caption: String(s.caption || ''),
      assetIds: shouldShowPhoto && picked ? [picked.id] : [],
      aiGenerated: !res.usedLocalFallback,
      titleAnimation: 'none',
      video: null,
    };
  });

  const now = new Date().toISOString();
  const deck: StudioDeck = {
    id: createId('sdeck'),
    ownerId,
    workspaceId,
    title: params.customTitle?.trim() || parsed?.title?.trim() || cleanTopic.slice(0, 60),
    topic: params.topicOrScript.trim(),
    aspectRatio: params.aspectRatio,
    presetId: params.presetId,
    headingFontFamily: headingFont,
    bodyFontFamily: bodyFont,
    customFontId: params.customFontId ?? null,
    bgColor,
    accentColor,
    textColor,
    referenceStyle: params.referenceStyle ?? null,
    watermark: params.watermark ? { ...params.watermark } : null,
    slides,
    caption:
      parsed?.caption?.trim() ||
      `${cleanTopic}\n\nSimpan postingan ini untuk bahan eksekusi berikutnya.`,
    createdAt: now,
    updatedAt: now,
  };

  if (!params.isAutoPilotItem) {
    await db.studioDecks.put(deck);
  }

  return {
    deck,
    usage: res.usage,
    usedAssetIds,
    usedLocalFallback: res.usedLocalFallback || !parsed,
    proxyError: res.proxyError,
  };
}

export async function refineSingleSlideWithAi(
  deck: StudioDeck,
  slideIndex: number,
  instruction: string,
  signal?: AbortSignal
): Promise<{ updatedSlide: StudioSlide; usage: UserUsageStatus }> {
  const slide = deck.slides[slideIndex];
  if (!slide) {
    throw new Error('Slide tidak ditemukan.');
  }

  const preset = getPresetMeta(deck.presetId);
  const res = await callManagedAiProxy({
    action: 'carousel_refine_slide',
    agentRole: 'designer',
    systemPrompt:
      'Kamu adalah Carousel Designer senior. Perbarui HANYA 1 slide sesuai instruksi user. Kembalikan JSON valid tanpa markdown.',
    prompt: [
      `Instruksi revisi: "${instruction}"`,
      `Slide saat ini: headline="${slide.headline}", subheadline="${slide.subheadline}", body="${slide.body}", tag="${slide.tag}"`,
      `Warna deck saat ini: bg="${deck.bgColor}", accent="${deck.accentColor}", text="${deck.textColor}"`,
      `Kembalikan JSON: { "headline": "...", "subheadline": "...", "body": "...", "tag": "...", "bgColor": "#hex (opsional)", "accentColor": "#hex (opsional)", "textColor": "#hex (opsional)" }`,
    ].join('\n'),
    signal,
  });

  const parsed = res.text
    ? parseResilientJson<{
        headline?: string;
        subheadline?: string;
        body?: string;
        tag?: string;
        bgColor?: string;
        accentColor?: string;
        textColor?: string;
      }>(res.text)
    : null;

  const lower = instruction.toLowerCase();
  const inferredBg =
    parsed?.bgColor ||
    (lower.includes('krem') || lower.includes('cream')
      ? '#F6EFE2'
      : lower.includes('gelap') || lower.includes('dark')
        ? '#0F172A'
        : deck.bgColor);
  const inferredText =
    parsed?.textColor || (inferredBg === '#0F172A' ? '#F8FAFC' : deck.textColor);
  const inferredAccent = parsed?.accentColor || deck.accentColor;

  const nextHeadline = parsed?.headline || slide.headline;
  const nextSub = parsed?.subheadline !== undefined ? parsed.subheadline : slide.subheadline;
  const nextBody = parsed?.body !== undefined ? parsed.body : slide.body;
  const nextTag = parsed?.tag !== undefined ? parsed.tag : slide.tag;

  const built = buildDeterministicSlideHtmlCss({
    role: slide.role,
    index: slide.index,
    total: deck.slides.length,
    headline: nextHeadline,
    subheadline: nextSub,
    body: nextBody,
    tag: nextTag,
    bgColor: inferredBg,
    surfaceColor: inferredBg === '#0F172A' ? '#1E293B' : preset.surfaceColor,
    accentColor: inferredAccent,
    textColor: inferredText,
    mutedColor: inferredBg === '#0F172A' ? '#94A3B8' : preset.mutedColor,
    headingFont: deck.headingFontFamily,
    bodyFont: deck.bodyFontFamily,
    photoPlaceholder: slide.assetIds[0] ? `vault://${slide.assetIds[0]}` : undefined,
    photoAssetId: slide.assetIds[0],
    presetId: deck.presetId,
    hasWatermarkLogo: Boolean(deck.watermark?.enabled && deck.watermark?.imageDataUrl),
    referenceStyle: deck.referenceStyle,
  });

  const updatedSlide: StudioSlide = {
    ...slide,
    headline: nextHeadline,
    subheadline: nextSub,
    body: nextBody,
    tag: nextTag,
    html: built.html,
    css: built.css,
    aiGenerated: true,
  };

  return { updatedSlide, usage: res.usage };
}

export async function listStudioDecks(): Promise<StudioDeck[]> {
  const { ownerId, workspaceId } = getActiveScopeIds();
  const rows = await db.studioDecks.where('workspaceId').equals(workspaceId).toArray();
  return rows
    .filter((d) => d.ownerId === ownerId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveStudioDeck(deck: StudioDeck): Promise<void> {
  await db.studioDecks.put({ ...deck, updatedAt: new Date().toISOString() });
}

export async function deleteStudioDeck(id: string): Promise<void> {
  await db.studioDecks.delete(id);
}

export async function duplicateStudioDeck(deck: StudioDeck): Promise<StudioDeck> {
  const now = new Date().toISOString();
  const copy: StudioDeck = {
    ...deck,
    id: createId('sdeck'),
    title: `${deck.title} (Copy)`,
    slides: deck.slides.map((s) => ({ ...s, id: createId('sslide') })),
    createdAt: now,
    updatedAt: now,
  };
  await db.studioDecks.put(copy);
  return copy;
}

export function rebuildSlideHtmlFromFields(deck: StudioDeck, slide: StudioSlide): StudioSlide {
  const preset = getPresetMeta(deck.presetId);
  const built = buildDeterministicSlideHtmlCss({
    role: slide.role,
    index: slide.index,
    total: deck.slides.length,
    headline: slide.headline,
    subheadline: slide.subheadline,
    body: slide.body,
    tag: slide.tag,
    bgColor: deck.bgColor,
    surfaceColor: preset.surfaceColor,
    accentColor: deck.accentColor,
    textColor: deck.textColor,
    mutedColor: preset.mutedColor,
    headingFont: deck.headingFontFamily,
    bodyFont: deck.bodyFontFamily,
    photoPlaceholder: slide.assetIds[0] ? `vault://${slide.assetIds[0]}` : undefined,
    photoAssetId: slide.assetIds[0],
    presetId: deck.presetId,
    hasWatermarkLogo: Boolean(deck.watermark?.enabled && deck.watermark?.imageDataUrl),
    referenceStyle: deck.referenceStyle,
  });
  return { ...slide, html: built.html, css: built.css };
}

export interface SlideLayerItem {
  id: string;
  tagName: string;
  label: string;
  hidden: boolean;
  locked: boolean;
  isImage: boolean;
}

export function listSlideLayers(html: string): SlideLayerItem[] {
  if (typeof DOMParser === 'undefined') return [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="cs-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('cs-root');
  if (!root) return [];
  const items: SlideLayerItem[] = [];
  root.querySelectorAll('[data-cs-el]').forEach((node) => {
    const el = node as HTMLElement;
    const id = el.getAttribute('data-cs-el');
    if (!id) return;
    const isImage = el.tagName === 'IMG';
    const rawText = isImage
      ? el.getAttribute('alt') || 'Foto Background'
      : (el.textContent || '').replace(/\s+/g, ' ').trim();
    const customLabel = el.getAttribute('data-cs-label');
    const prefix =
      el.tagName === 'H1' || el.tagName === 'H2'
        ? 'Headline'
        : el.tagName === 'P'
          ? 'Teks'
          : isImage
            ? 'Gambar'
            : 'Elemen';
    items.push({
      id,
      tagName: el.tagName.toLowerCase(),
      label: customLabel || (rawText ? `${prefix}: ${rawText.slice(0, 26)}` : `${prefix} (${id})`),
      hidden: el.style.display === 'none',
      locked: el.getAttribute('data-cs-locked') === 'true',
      isImage,
    });
  });
  return items;
}

/**
 * Automatically separates legacy embedded red circle SVGs inside <h1> and untagged .cs-sparkle
 * SVGs into independent, selectable, transformable, and recolorable layers.
 */
export function upgradeLegacyOrnamentLayers(html: string): string {
  if (typeof DOMParser === 'undefined') return html;
  if (!html.includes('cs-circle-wrap') && !html.includes('cs-sparkle')) return html;

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="cs-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('cs-root');
  if (!root) return html;
  let changed = false;

  // 1. Extract embedded red circle SVG out of .cs-circle-wrap inside headline
  root.querySelectorAll('.cs-circle-wrap').forEach((wrap) => {
    const svg = wrap.querySelector('svg.cs-circle-svg');
    const titleBlock = (wrap.closest('.cs-title-block') || wrap.closest('.cs-main') || root) as HTMLElement;
    if (svg && !root.querySelector('[data-cs-el="el-circle"]')) {
      const div = doc.createElement('div');
      div.className = 'cs-ornament-circle';
      div.setAttribute('data-cs-el', 'el-circle');
      div.setAttribute('data-cs-ornament', 'true');
      div.setAttribute('data-cs-label', 'Ornamen Lingkaran');
      div.style.cssText =
        'position:absolute;left:16%;bottom:-10px;width:68%;height:118px;transform:translate(0px, 0px);z-index:4;pointer-events:auto;cursor:pointer;';
      svg.removeAttribute('class');
      svg.setAttribute('style', 'width:100%;height:100%;display:block;overflow:visible;');
      div.appendChild(svg);
      titleBlock.insertBefore(div, titleBlock.firstChild);
    }
    const textNode = doc.createTextNode(wrap.textContent || '');
    wrap.replaceWith(textNode);
    changed = true;
  });

  // 2. Make untagged .cs-sparkle SVGs independent selectable ornament layers
  const sparkleLabels = [
    'Sparkle Kiri Atas',
    'Sparkle Kanan',
    'Sparkle Kiri Bawah',
    'Sparkle Kanan Bawah',
  ];
  let sparkleIdx = 0;
  root.querySelectorAll('.cs-sparkle').forEach((node) => {
    const el = node as HTMLElement;
    sparkleIdx += 1;
    if (!el.getAttribute('data-cs-el')) {
      el.setAttribute('data-cs-el', `el-sparkle-${sparkleIdx}`);
      el.setAttribute('data-cs-ornament', 'true');
      el.setAttribute('data-cs-label', sparkleLabels[sparkleIdx - 1] || `Sparkle #${sparkleIdx}`);
      el.style.pointerEvents = 'auto';
      el.style.cursor = 'pointer';
      el.style.zIndex = '5';
      changed = true;
    }
  });

  return changed ? root.innerHTML : html;
}

export function toggleSlideLayerLock(html: string, elId: string): string {
  if (typeof DOMParser === 'undefined') return html;
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="cs-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('cs-root');
  const target = root?.querySelector(`[data-cs-el="${elId}"]`) as HTMLElement | null;
  if (!root || !target) return html;
  if (target.getAttribute('data-cs-locked') === 'true') {
    target.removeAttribute('data-cs-locked');
  } else {
    target.setAttribute('data-cs-locked', 'true');
  }
  return root.innerHTML;
}

export function duplicateSlideLayer(
  html: string,
  elId: string
): { html: string; newElId: string | null } {
  if (typeof DOMParser === 'undefined') return { html, newElId: null };
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="cs-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('cs-root');
  const target = root?.querySelector(`[data-cs-el="${elId}"]`) as HTMLElement | null;
  if (!root || !target || !target.parentElement) return { html, newElId: null };
  const newElId = `el-dup-${Date.now().toString(36)}`;
  const clone = target.cloneNode(true) as HTMLElement;
  clone.setAttribute('data-cs-el', newElId);
  clone.removeAttribute('data-cs-locked');
  const cur = parseElementTransform(clone.style.transform || '');
  clone.style.transform = formatElementTransform({
    ...cur,
    x: cur.x + 28,
    y: cur.y + 28,
  });
  target.parentElement.insertBefore(clone, target.nextSibling);
  return { html: root.innerHTML, newElId };
}

export function resetSlideElementTransform(html: string, elId: string): string {
  if (typeof DOMParser === 'undefined') return html;
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="cs-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('cs-root');
  const target = root?.querySelector(`[data-cs-el="${elId}"]`) as HTMLElement | null;
  if (!root || !target) return html;
  target.style.transform = '';
  target.style.width = '';
  return root.innerHTML;
}

export function toggleSlideLayerVisibility(html: string, elId: string): string {
  if (typeof DOMParser === 'undefined') return html;
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="cs-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('cs-root');
  const target = root?.querySelector(`[data-cs-el="${elId}"]`) as HTMLElement | null;
  if (!root || !target) return html;
  target.style.display = target.style.display === 'none' ? '' : 'none';
  return root.innerHTML;
}

export function deleteSlideLayer(html: string, elId: string): string {
  if (typeof DOMParser === 'undefined') return html;
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="cs-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('cs-root');
  const target = root?.querySelector(`[data-cs-el="${elId}"]`) as HTMLElement | null;
  if (!root || !target) return html;
  target.remove();
  return root.innerHTML;
}

export function reorderSlideLayer(
  html: string,
  elId: string,
  direction: 'up' | 'down'
): string {
  if (typeof DOMParser === 'undefined') return html;
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="cs-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('cs-root');
  const target = root?.querySelector(`[data-cs-el="${elId}"]`) as HTMLElement | null;
  if (!root || !target || !target.parentElement) return html;
  const parent = target.parentElement;
  if (direction === 'up') {
    const prev = target.previousElementSibling;
    if (prev) {
      parent.insertBefore(target, prev);
    } else {
      const z = Number.parseInt(target.style.zIndex || '2', 10);
      target.style.zIndex = String(z + 1);
    }
  } else {
    const next = target.nextElementSibling;
    if (next) {
      parent.insertBefore(next, target);
    } else {
      const z = Number.parseInt(target.style.zIndex || '2', 10);
      target.style.zIndex = String(Math.max(0, z - 1));
    }
  }
  return root.innerHTML;
}

export function addTextLayerToSlide(
  html: string,
  initialText = 'Teks baru — klik 2× untuk edit'
): { html: string; elId: string } {
  const elId = `el-txt-${Date.now().toString(36)}`;
  if (typeof DOMParser === 'undefined') return { html, elId };
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="cs-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('cs-root');
  if (!root) return { html, elId };
  const host = (root.querySelector('.cs-main') ||
    root.querySelector('.cs-canvas') ||
    root) as HTMLElement;
  const p = doc.createElement('p');
  p.setAttribute('data-cs-el', elId);
  p.style.cssText =
    'position:relative;z-index:5;margin:12px 0;font-size:32px;font-weight:600;color:inherit;';
  p.textContent = initialText;
  host.appendChild(p);
  return { html: root.innerHTML, elId };
}

export function nudgeSlideElement(html: string, elId: string, dx: number, dy: number): string {
  if (typeof DOMParser === 'undefined') return html;
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="cs-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('cs-root');
  const target = root?.querySelector(`[data-cs-el="${elId}"]`) as HTMLElement | null;
  if (!root || !target || target.getAttribute('data-cs-locked') === 'true') return html;
  const cur = parseElementTransform(target.style.transform || '');
  target.style.transform = formatElementTransform({
    ...cur,
    x: cur.x + dx,
    y: cur.y + dy,
  });
  return root.innerHTML;
}

export async function createBlankStudioDeck(opts: {
  aspectRatio: StudioAspectRatio;
  headingFontFamily: string;
  bodyFontFamily: string;
  customFontId?: string | null;
  watermark?: DeckWatermarkConfig | null;
  referenceStyle?: ReferenceStyleToken | null;
  brandHandle?: string;
}): Promise<StudioDeck> {
  const { ownerId, workspaceId } = getActiveScopeIds();
  const style = opts.referenceStyle;
  const preset = getPresetMeta('editorial');
  const bgColor = style?.bgColor || preset.bgColor;
  const surfaceColor = style?.surfaceColor || preset.surfaceColor;
  const accentColor = style?.accentColor || preset.accentColor;
  const textColor = style?.textColor || preset.textColor;
  const mutedColor = style?.mutedColor || preset.mutedColor;
  const hasWatermarkLogo = Boolean(opts.watermark?.enabled && opts.watermark?.imageDataUrl);

  const defs: Array<{
    role: 'cover' | 'content' | 'cta';
    tag: string;
    headline: string;
    subheadline: string;
    body: string;
  }> = [
    {
      role: 'cover',
      tag: 'Cover',
      headline: 'Judul Carousel Baru',
      subheadline: 'Klik 2× pada teks untuk mulai mengedit langsung di kanvas.',
      body: '',
    },
    {
      role: 'content',
      tag: 'Poin 1',
      headline: 'Ide Utama Pertama',
      subheadline: '',
      body: 'Tuliskan konteks atau contoh konkret yang mudah diikuti audiens.',
    },
    {
      role: 'cta',
      tag: 'Penutup',
      headline: 'Simpan & Bagikan Jika Bermanfaat',
      subheadline: 'Tambahkan ajakan ringan untuk audiensmu.',
      body: '',
    },
  ];

  const slides: StudioSlide[] = defs.map((d, idx) => {
    const built = buildDeterministicSlideHtmlCss({
      role: d.role,
      index: idx,
      total: defs.length,
      headline: d.headline,
      subheadline: d.subheadline,
      body: d.body,
      tag: d.tag,
      bgColor,
      surfaceColor,
      accentColor,
      textColor,
      mutedColor,
      headingFont: opts.headingFontFamily,
      bodyFont: opts.bodyFontFamily,
      presetId: 'editorial',
      brandHandle: opts.brandHandle,
      hasWatermarkLogo,
      referenceStyle: style,
    });
    return {
      id: createId('sslide'),
      index: idx,
      role: d.role,
      html: built.html,
      css: built.css,
      headline: d.headline,
      subheadline: d.subheadline,
      body: d.body,
      tag: d.tag,
      caption: '',
      assetIds: [],
      aiGenerated: false,
      titleAnimation: 'none',
      video: null,
    };
  });

  const now = new Date().toISOString();
  const deck: StudioDeck = {
    id: createId('sdeck'),
    ownerId,
    workspaceId,
    title: 'Carousel Kosong',
    topic: '',
    aspectRatio: opts.aspectRatio,
    presetId: 'editorial',
    headingFontFamily: opts.headingFontFamily,
    bodyFontFamily: opts.bodyFontFamily,
    customFontId: opts.customFontId ?? null,
    bgColor,
    accentColor,
    textColor,
    referenceStyle: style ?? null,
    watermark: opts.watermark ? { ...opts.watermark } : null,
    slides,
    caption: '',
    createdAt: now,
    updatedAt: now,
  };

  await db.studioDecks.put(deck);
  return deck;
}
