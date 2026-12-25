import {
  Circle,
  FabricImage,
  Gradient,
  Line,
  Rect,
  Shadow,
  StaticCanvas,
  Textbox,
  cache,
  filters as fabricFilters,
  loadSVGFromString,
  util,
  type FabricObject,
} from 'fabric';
import { ensureGoogleFontLoaded, hydrateUploadedFonts } from '@/services/fonts/fontService';
import type {
  AdjustmentSlideElement,
  ImageSlideElement,
  ShapeSlideElement,
  Slide,
  SlideElement,
  SvgSlideElement,
  TextSlideElement,
} from '@/types/project';

const SINGLE_WEIGHT_DISPLAY_FONTS = new Set([
  'bebas neue',
  'abril fatface',
  'instrument serif',
]);

export function resolveFabricFontWeight(
  fontFamily: string,
  fontWeight?: number | string
): string {
  const clean = (fontFamily || '').replace(/['"]/g, '').split(',')[0].trim().toLowerCase();
  if (SINGLE_WEIGHT_DISPLAY_FONTS.has(clean)) {
    return '400';
  }
  return String(fontWeight || 400);
}

export async function ensureSlideFontsLoaded(
  slide: Slide,
  timeoutMs = 2500
): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;

  await hydrateUploadedFonts().catch(() => undefined);

  const uniqueSpecs = new Map<string, { family: string; weight: string; style: string }>();
  const families = new Set<string>();

  for (const el of slide.elements) {
    if (el.hidden) continue;
    if (el.type !== 'text' && el.type !== 'heading' && el.type !== 'paragraph') continue;
    const txt = el as TextSlideElement;
    const family =
      (txt.fontFamily || 'Plus Jakarta Sans').replace(/['"]/g, '').split(',')[0].trim() ||
      'Plus Jakarta Sans';
    const weight = resolveFabricFontWeight(family, txt.fontWeight);
    const style = txt.italic ? 'italic' : 'normal';
    families.add(family);
    const key = `${style}:${weight}:${family.toLowerCase()}`;
    if (!uniqueSpecs.has(key)) {
      uniqueSpecs.set(key, { family, weight, style });
    }
  }

  await Promise.allSettled(
    Array.from(families).map((family) => ensureGoogleFontLoaded(family))
  );

  const loadPromises: Array<Promise<unknown>> = [];
  if (typeof document.fonts.load === 'function') {
    for (const spec of uniqueSpecs.values()) {
      loadPromises.push(
        document.fonts
          .load(`${spec.style} ${spec.weight} 48px "${spec.family}"`)
          .catch(() => undefined)
      );
      if (spec.weight !== '400') {
        loadPromises.push(
          document.fonts
            .load(`${spec.style} 400 48px "${spec.family}"`)
            .catch(() => undefined)
        );
      }
    }
  }
  if (document.fonts.ready) {
    loadPromises.push(document.fonts.ready.catch(() => undefined));
  }

  if (loadPromises.length > 0) {
    await Promise.race([
      Promise.allSettled(loadPromises).then(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }

  for (const family of families) {
    try {
      cache.clearFontCache(family);
    } catch {
      // ignore in non-browser/jsdom environments
    }
  }
}

export function computeFabricLineGeometry(
  sh: Pick<ShapeSlideElement, 'x' | 'y' | 'width' | 'height' | 'fill' | 'strokeWidth' | 'dashArray'>
): {
  coords: [number, number, number, number];
  left: number;
  top: number;
  stroke: string;
  strokeWidth: number;
  strokeDashArray?: number[];
} {
  const isVertical = sh.height > sh.width;
  return {
    coords: isVertical ? [0, 0, 0, Math.max(4, sh.height)] : [0, 0, Math.max(4, sh.width), 0],
    left: sh.x,
    top: sh.y,
    stroke: sh.fill || '#CBD5E1',
    strokeWidth: isVertical
      ? Math.max(1, sh.width || sh.strokeWidth || 2)
      : Math.max(1, sh.height || sh.strokeWidth || 2),
    strokeDashArray: sh.dashArray,
  };
}

export type TaggedFabricObject = FabricObject & {
  elementId?: string;
  elementType?: SlideElement['type'];
};

function transformTextDisplay(text: string, mode: TextSlideElement['textTransform']): string {
  if (mode === 'uppercase') return text.toUpperCase();
  if (mode === 'lowercase') return text.toLowerCase();
  if (mode === 'capitalize') {
    return text.replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return text;
}

function buildShadow(el: SlideElement): Shadow | undefined {
  if (!el.shadow?.enabled) return undefined;
  return new Shadow({
    color: el.shadow.color || 'rgba(15, 23, 42, 0.28)',
    blur: el.shadow.blur ?? 12,
    offsetX: el.shadow.offsetX ?? 0,
    offsetY: el.shadow.offsetY ?? 4,
  });
}

function applyCommonProps(obj: TaggedFabricObject, el: SlideElement, interactive: boolean): void {
  const canInteract = interactive && !el.locked;
  obj.set({
    left: el.x,
    top: el.y,
    angle: el.rotation || 0,
    opacity: el.opacity ?? 1,
    originX: 'left',
    originY: 'top',
    selectable: canInteract,
    evented: interactive,
    hasControls: canInteract,
    hasBorders: interactive,
    lockMovementX: el.locked,
    lockMovementY: el.locked,
    lockScalingX: el.locked,
    lockScalingY: el.locked,
    lockRotation: el.locked,
    shadow: buildShadow(el),
    globalCompositeOperation: el.blendMode || 'source-over',
    // objectCaching: ON (default) — Fabric caches each object to an offscreen
    // canvas, dramatically cutting repaint cost per frame.
    // noScaleCache: false — regenerate cache on scale so HiDPI stays sharp.
  });
  obj.elementId = el.id;
  obj.elementType = el.type;
}

async function createFabricObjectForElement(
  el: SlideElement,
  interactive: boolean
): Promise<TaggedFabricObject | null> {
  if (el.hidden) return null;

  if (el.type === 'text' || el.type === 'heading' || el.type === 'paragraph') {
    const txt = el as TextSlideElement;
    const family = txt.fontFamily || 'Plus Jakarta Sans';
    const resolvedWeight = resolveFabricFontWeight(family, txt.fontWeight);
    const displayText = transformTextDisplay(txt.text || '', txt.textTransform);
    const textbox = new Textbox(displayText, {
      left: txt.x,
      top: txt.y,
      width: Math.max(40, txt.width),
      fontFamily: family,
      fontSize: Math.max(8, txt.fontSize || 24),
      fontWeight: resolvedWeight,
      fontStyle: txt.italic ? 'italic' : 'normal',
      underline: Boolean(txt.underline),
      textAlign: txt.textAlign || 'left',
      lineHeight: txt.lineHeight || 1.35,
      charSpacing: txt.letterSpacing || 0,
      fill: txt.color === 'transparent' ? 'transparent' : (txt.color || '#1F2933'),
      backgroundColor: txt.backgroundColor || '',
      stroke: txt.strokeWidth && txt.strokeWidth > 0 ? txt.strokeColor || '#000000' : undefined,
      strokeWidth: txt.strokeWidth || 0,
      paintFirst: txt.strokeWidth && txt.strokeWidth > 0 ? 'stroke' : 'fill',
      editable: interactive && !txt.locked,
      splitByGrapheme: false,
      objectCaching: false,
      noScaleCache: true,
    }) as TaggedFabricObject;
    applyCommonProps(textbox, txt, interactive);
    return textbox;
  }

  if (el.type === 'rect') {
    const sh = el as ShapeSlideElement;
    const rect = new Rect({
      left: sh.x,
      top: sh.y,
      width: Math.max(4, sh.width),
      height: Math.max(4, sh.height),
      rx: sh.borderRadius || 0,
      ry: sh.borderRadius || 0,
      fill: sh.fill || '#E5E7EB',
      stroke: sh.strokeWidth > 0 ? sh.stroke : undefined,
      strokeWidth: sh.strokeWidth || 0,
    }) as TaggedFabricObject;
    applyCommonProps(rect, sh, interactive);
    return rect;
  }

  if (el.type === 'circle') {
    const sh = el as ShapeSlideElement;
    const radius = Math.max(4, Math.min(sh.width, sh.height) / 2);
    const circle = new Circle({
      left: sh.x,
      top: sh.y,
      radius,
      scaleX: sh.width / (radius * 2),
      scaleY: sh.height / (radius * 2),
      fill: sh.fill || '#E5E7EB',
      stroke: sh.strokeWidth > 0 ? sh.stroke : undefined,
      strokeWidth: sh.strokeWidth || 0,
    }) as TaggedFabricObject;
    applyCommonProps(circle, sh, interactive);
    return circle;
  }

  if (el.type === 'line' || el.type === 'divider') {
    const sh = el as ShapeSlideElement;
    const geom = computeFabricLineGeometry(sh);
    const line = new Line(geom.coords, {
      left: geom.left,
      top: geom.top,
      stroke: geom.stroke,
      strokeWidth: geom.strokeWidth,
      strokeDashArray: geom.strokeDashArray,
    }) as TaggedFabricObject;
    applyCommonProps(line, sh, interactive);
    return line;
  }

  if (el.type === 'image' || el.type === 'logo') {
    const im = el as ImageSlideElement;
    if (!im.src) return null;
    try {
      const img = (await FabricImage.fromURL(im.src, { crossOrigin: 'anonymous' })) as TaggedFabricObject & FabricImage;
      const natW = Math.max(1, img.width || im.width);
      const natH = Math.max(1, img.height || im.height);
      if (im.fit === 'contain') {
        const uniformScale = Math.min(im.width / natW, im.height / natH);
        const drawnW = natW * uniformScale;
        const drawnH = natH * uniformScale;
        applyCommonProps(img, im, interactive);
        img.set({
          scaleX: uniformScale,
          scaleY: uniformScale,
          left: im.x + (im.width - drawnW) / 2,
          top: im.y + (im.height - drawnH) / 2,
          stroke: im.strokeWidth && im.strokeWidth > 0 ? im.stroke : undefined,
          strokeWidth: im.strokeWidth || 0,
        });
        return img;
      }

      const scaleX = im.width / natW;
      const scaleY = im.height / natH;
      img.set({
        scaleX,
        scaleY,
        stroke: im.strokeWidth && im.strokeWidth > 0 ? im.stroke : undefined,
        strokeWidth: im.strokeWidth || 0,
      });
      if (im.borderRadius && im.borderRadius > 0) {
        img.clipPath = new Rect({
          width: natW,
          height: natH,
          rx: im.borderRadius / Math.max(scaleX, 0.01),
          ry: im.borderRadius / Math.max(scaleY, 0.01),
          originX: 'center',
          originY: 'center',
        });
      }
      if (im.filters) {
        const applied: FabricImage['filters'] = [];
        if (typeof im.filters.brightness === 'number' && im.filters.brightness !== 0) {
          applied.push(new fabricFilters.Brightness({ brightness: im.filters.brightness }));
        }
        if (typeof im.filters.contrast === 'number' && im.filters.contrast !== 0) {
          applied.push(new fabricFilters.Contrast({ contrast: im.filters.contrast }));
        }
        if (typeof im.filters.saturation === 'number' && im.filters.saturation !== 0) {
          applied.push(new fabricFilters.Saturation({ saturation: im.filters.saturation }));
        }
        if (typeof im.filters.blur === 'number' && im.filters.blur > 0) {
          applied.push(new fabricFilters.Blur({ blur: im.filters.blur }));
        }
        if (im.filters.grayscale) {
          applied.push(new fabricFilters.Grayscale());
        }
        if (im.filters.sepia) {
          applied.push(new fabricFilters.Sepia());
        }
        if (im.filters.tintColor && (im.filters.tintOpacity ?? 0) > 0) {
          applied.push(
            new fabricFilters.BlendColor({
              color: im.filters.tintColor,
              mode: 'tint',
              alpha: im.filters.tintOpacity ?? 0.35,
            })
          );
        }
        if (applied.length > 0) {
          img.filters = applied;
          img.applyFilters();
        }
      }
      applyCommonProps(img, im, interactive);
      return img;
    } catch {
      const placeholder = new Rect({
        width: im.width,
        height: im.height,
        rx: im.borderRadius || 12,
        ry: im.borderRadius || 12,
        fill: '#E2E8F0',
        stroke: '#94A3B8',
        strokeWidth: 2,
      }) as TaggedFabricObject;
      applyCommonProps(placeholder, im, interactive);
      return placeholder;
    }
  }

  if (el.type === 'svg') {
    const svgEl = el as SvgSlideElement;
    try {
      const parsed = await loadSVGFromString(svgEl.svgContent);
      const objs = (parsed.objects || []).filter((o): o is FabricObject => Boolean(o));
      if (objs.length === 0) return null;
      objs.forEach((child) => {
        if (svgEl.fill) child.set('fill', svgEl.fill);
        if (svgEl.stroke) child.set('stroke', svgEl.stroke);
      });
      const grouped = util.groupSVGElements(objs, parsed.options) as TaggedFabricObject;
      const bw = Math.max(1, grouped.width || 100);
      const bh = Math.max(1, grouped.height || 100);
      grouped.set({
        scaleX: svgEl.width / bw,
        scaleY: svgEl.height / bh,
      });
      applyCommonProps(grouped, svgEl, interactive);
      return grouped;
    } catch {
      return null;
    }
  }

  if (el.type === 'adjustment') {
    const adj = el as AdjustmentSlideElement;
    const w = Math.max(20, adj.width);
    const h = Math.max(20, adj.height);
    const intensity = Math.max(-1, Math.min(1, adj.intensity ?? 0.35));

    let fill: string | Gradient<'radial'> = adj.tintColor || '#2F5D50';
    let resolvedBlend: GlobalCompositeOperation = adj.blendMode || 'soft-light';
    let resolvedOpacity = adj.opacity ?? Math.min(1, Math.max(0.08, Math.abs(intensity)));

    if (adj.adjustmentKind === 'vignette') {
      fill = new Gradient({
        type: 'radial',
        coords: { x1: w / 2, y1: h / 2, r1: Math.min(w, h) * 0.22, x2: w / 2, y2: h / 2, r2: Math.max(w, h) * 0.7 },
        colorStops: [
          { offset: 0, color: 'rgba(0,0,0,0)' },
          { offset: 1, color: adj.tintColor || 'rgba(0,0,0,0.72)' },
        ],
      });
      resolvedBlend = adj.blendMode || 'multiply';
    } else if (adj.adjustmentKind === 'brightness-contrast') {
      fill = intensity >= 0 ? '#FFFFFF' : '#000000';
      resolvedBlend = adj.blendMode || (intensity >= 0 ? 'soft-light' : 'multiply');
    } else if (adj.adjustmentKind === 'hue-saturation') {
      fill = adj.tintColor || '#808080';
      resolvedBlend = adj.blendMode || (intensity < 0 ? 'saturation' : 'color');
    } else if (adj.adjustmentKind === 'blur-grain') {
      fill = adj.tintColor || 'rgba(255,255,255,0.28)';
      resolvedBlend = adj.blendMode || 'screen';
    } else {
      // color-tint
      fill = adj.tintColor || '#2F5D50';
      resolvedBlend = adj.blendMode || 'multiply';
    }

    const adjRect = new Rect({
      left: adj.x,
      top: adj.y,
      width: w,
      height: h,
      fill,
    }) as TaggedFabricObject;
    applyCommonProps(adjRect, { ...adj, opacity: resolvedOpacity, blendMode: resolvedBlend }, interactive);
    return adjRect;
  }

  return null;
}

function buildClipMaskFromElement(maskEl: SlideElement): FabricObject {
  if (maskEl.type === 'circle') {
    const radius = Math.max(4, Math.min(maskEl.width, maskEl.height) / 2);
    return new Circle({
      left: maskEl.x,
      top: maskEl.y,
      radius,
      scaleX: maskEl.width / (radius * 2),
      scaleY: maskEl.height / (radius * 2),
      angle: maskEl.rotation || 0,
      originX: 'left',
      originY: 'top',
      absolutePositioned: true,
    });
  }
  const borderRadius =
    'borderRadius' in maskEl && typeof maskEl.borderRadius === 'number' ? maskEl.borderRadius : 0;
  return new Rect({
    left: maskEl.x,
    top: maskEl.y,
    width: Math.max(4, maskEl.width),
    height: Math.max(4, maskEl.height),
    rx: borderRadius,
    ry: borderRadius,
    angle: maskEl.rotation || 0,
    originX: 'left',
    originY: 'top',
    absolutePositioned: true,
  });
}

export async function renderSlideToFabricCanvas(
  canvas: StaticCanvas,
  slide: Slide,
  logicalWidth: number,
  logicalHeight: number,
  options: {
    interactive?: boolean;
    renderScale?: number;
    shouldAbort?: () => boolean;
  } = {}
): Promise<void> {
  const { interactive = false, renderScale = 1, shouldAbort } = options;

  await ensureSlideFontsLoaded(slide);
  if (shouldAbort?.()) return;

  canvas.clear();

  if (slide.backgroundGradientStops && slide.backgroundGradientStops.length >= 2) {
    canvas.backgroundColor = new Gradient({
      type: 'linear',
      coords: { x1: 0, y1: 0, x2: logicalWidth, y2: logicalHeight },
      colorStops: slide.backgroundGradientStops,
    });
  } else if (slide.backgroundGradientTo) {
    canvas.backgroundColor = new Gradient({
      type: 'linear',
      coords: { x1: 0, y1: 0, x2: logicalWidth, y2: logicalHeight },
      colorStops: [
        { offset: 0, color: slide.background || '#FFFFFF' },
        { offset: 1, color: slide.backgroundGradientTo },
      ],
    });
  } else {
    canvas.backgroundColor = slide.background || '#FFFFFF';
  }

  canvas.setZoom(renderScale);

  const sorted = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex);
  const byId = new Map(slide.elements.map((el) => [el.id, el]));
  for (const el of sorted) {
    if (shouldAbort?.()) return;
    const obj = await createFabricObjectForElement(el, interactive);
    if (shouldAbort?.()) return;
    if (obj) {
      if (el.clipToElementId) {
        const maskEl = byId.get(el.clipToElementId);
        if (maskEl && !maskEl.hidden) {
          obj.clipPath = buildClipMaskFromElement(maskEl);
        }
      }
      canvas.add(obj);
    }
  }

  canvas.renderAll();
}

export function extractElementUpdateFromFabricObject(
  obj: TaggedFabricObject,
  existing: SlideElement
): Partial<SlideElement> {
  const left = Math.round(obj.left ?? existing.x);
  const top = Math.round(obj.top ?? existing.y);
  const rotation = Math.round(obj.angle ?? existing.rotation ?? 0);

  if (existing.type === 'text' || existing.type === 'heading' || existing.type === 'paragraph') {
    const tb = obj as unknown as Textbox;
    const scaleY = tb.scaleY ?? 1;
    const width = Math.max(40, Math.round((tb.width ?? existing.width) * (tb.scaleX ?? 1)));
    const height = Math.max(24, Math.round((tb.height ?? existing.height) * scaleY));
    const fontSizePatch =
      Math.abs(scaleY - 1) > 0.01
        ? {
            fontSize: Math.max(
              8,
              Math.round(((existing as TextSlideElement).fontSize || 24) * scaleY)
            ),
          }
        : {};
    return {
      x: left,
      y: top,
      width,
      height,
      rotation,
      text: tb.text ?? (existing as TextSlideElement).text,
      ...fontSizePatch,
    } as Partial<TextSlideElement>;
  }

  const scaledW = Math.max(4, Math.round((obj.width ?? existing.width) * (obj.scaleX ?? 1)));
  const scaledH = Math.max(4, Math.round((obj.height ?? existing.height) * (obj.scaleY ?? 1)));
  const isLine = existing.type === 'line' || existing.type === 'divider';
  const isVerticalLine = isLine && existing.height > existing.width;
  return {
    x: left,
    y: top,
    width: isLine ? (isVerticalLine ? existing.width : scaledW) : scaledW,
    height: isLine ? (isVerticalLine ? scaledH : existing.height) : scaledH,
    rotation,
  };
}

export async function renderSlidePreviewDataUrl(
  slide: Slide,
  logicalWidth: number,
  logicalHeight: number,
  previewWidth = 540,
  format: 'png' | 'jpeg' = 'png',
  quality = 1
): Promise<string> {
  const targetW = Math.max(240, Math.round(previewWidth));
  const targetH = Math.max(240, Math.round((logicalHeight / Math.max(logicalWidth, 1)) * targetW));
  const renderScale = targetW / Math.max(logicalWidth, 1);

  const canvasEl = document.createElement('canvas');
  canvasEl.width = targetW;
  canvasEl.height = targetH;

  const staticCanvas = new StaticCanvas(canvasEl, {
    width: targetW,
    height: targetH,
    enableRetinaScaling: false,
  });

  try {
    await ensureSlideFontsLoaded(slide);
    await renderSlideToFabricCanvas(staticCanvas, slide, logicalWidth, logicalHeight, {
      interactive: false,
      renderScale,
    });
    return staticCanvas.toDataURL({
      format,
      quality,
      multiplier: 1,
    });
  } finally {
    void staticCanvas.dispose();
  }
}
