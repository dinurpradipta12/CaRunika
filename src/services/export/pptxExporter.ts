import { saveAs } from 'file-saver';
import { db } from '@/services/storage/db';
import type { ExportResult } from '@/services/export/exportEngine';
import type {
  ImageSlideElement,
  Project,
  ShapeSlideElement,
  SvgSlideElement,
  TextSlideElement,
} from '@/types/project';
import { createId } from '@/utils/id';

export interface PptxExportOptions {
  slideIndices?: number[];
  filenamePrefix?: string;
  onProgress?: (progress: {
    current: number;
    total: number;
    message: string;
    completedIndices: number[];
    failedSlides: Array<{ slideIndex: number; error: string }>;
  }) => void;
}

interface ParsedColor {
  hex: string;
  transparency: number; // 0 = opaque, 100 = fully transparent
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'carousel'
  );
}

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
}

function parseColorToPptx(input: string | undefined, fallbackHex = '111827', elementOpacity = 1): ParsedColor {
  const baseTransparency = Math.max(0, Math.min(100, Math.round((1 - (elementOpacity ?? 1)) * 100)));
  if (!input || input.trim() === '' || input === 'transparent') {
    return {
      hex: fallbackHex,
      transparency: input === 'transparent' ? 100 : baseTransparency,
    };
  }

  const trimmed = input.trim();

  // #RGB or #RRGGBB or #RRGGBBAA
  if (trimmed.startsWith('#')) {
    const raw = trimmed.slice(1);
    if (raw.length === 3) {
      const expanded = raw
        .split('')
        .map((c) => c + c)
        .join('')
        .toUpperCase();
      return { hex: expanded, transparency: baseTransparency };
    }
    if (raw.length === 6) {
      return { hex: raw.toUpperCase(), transparency: baseTransparency };
    }
    if (raw.length === 8) {
      const hex = raw.slice(0, 6).toUpperCase();
      const alpha = parseInt(raw.slice(6, 8), 16) / 255;
      const combinedAlpha = alpha * (elementOpacity ?? 1);
      return {
        hex,
        transparency: Math.max(0, Math.min(100, Math.round((1 - combinedAlpha) * 100))),
      };
    }
  }

  // rgb(...) or rgba(...)
  const rgbMatch = trimmed.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    const a = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
    const combinedAlpha = Math.max(0, Math.min(1, a)) * (elementOpacity ?? 1);
    return {
      hex: `${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`,
      transparency: Math.max(0, Math.min(100, Math.round((1 - combinedAlpha) * 100))),
    };
  }

  return { hex: fallbackHex, transparency: baseTransparency };
}

function transformTextDisplay(text: string, mode: TextSlideElement['textTransform']): string {
  if (mode === 'uppercase') return text.toUpperCase();
  if (mode === 'lowercase') return text.toLowerCase();
  if (mode === 'capitalize') {
    return text.replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return text;
}

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Export a Carousel Studio project to an editable `.pptx` deck compatible with Canva Design Import.
 * Text layers, typography, shapes, colors, and images remain separate editable objects.
 */
export async function exportProjectToPptx(
  project: Project,
  options: PptxExportOptions = {}
): Promise<ExportResult> {
  const { slideIndices, filenamePrefix, onProgress } = options;

  const validIndices =
    slideIndices && slideIndices.length > 0
      ? Array.from(new Set(slideIndices.filter((i) => i >= 0 && i < project.slides.length))).sort((a, b) => a - b)
      : project.slides.map((_, idx) => idx);

  if (validIndices.length === 0) {
    throw new Error('Select at least one slide to export.');
  }

  const PptxGenJS = (await import('pptxgenjs')).default;
  const pptx = new PptxGenJS();

  const logicalW = Math.max(320, project.width || 1080);
  const logicalH = Math.max(320, project.height || 1350);
  const pxToIn = (px: number) => px / 96;

  const layoutWidthIn = pxToIn(logicalW);
  const layoutHeightIn = pxToIn(logicalH);
  pptx.defineLayout({ name: 'CAROUSEL', width: layoutWidthIn, height: layoutHeightIn });
  pptx.layout = 'CAROUSEL';
  pptx.title = project.title || 'CaRunika Carousel';
  pptx.subject = 'Editable Carousel Export for Canva';

  const completedIndices: number[] = [];
  const failedSlides: Array<{ slideIndex: number; error: string }> = [];

  for (let i = 0; i < validIndices.length; i++) {
    const slideIndex = validIndices[i];
    const slide = project.slides[slideIndex];

    onProgress?.({
      current: i + 1,
      total: validIndices.length,
      message: `Building editable PPTX slide ${i + 1} of ${validIndices.length}...`,
      completedIndices: [...completedIndices],
      failedSlides: [...failedSlides],
    });

    try {
      const pptxSlide = pptx.addSlide();
      const bgParsed = parseColorToPptx(slide.background, 'FFFFFF', 1);
      pptxSlide.background = { color: bgParsed.hex };

      const sorted = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex);

      for (const el of sorted) {
        if (el.hidden) continue;

        const x = pxToIn(el.x);
        const y = pxToIn(el.y);
        const w = Math.max(0.05, pxToIn(el.width));
        const h = Math.max(0.05, pxToIn(el.height));
        const rotate = el.rotation || 0;

        if (el.type === 'text' || el.type === 'heading' || el.type === 'paragraph') {
          const txt = el as TextSlideElement;
          const displayText = transformTextDisplay(txt.text || '', txt.textTransform);
          const colorParsed = parseColorToPptx(txt.color, '1F2933', txt.opacity);
          const bgFill = txt.backgroundColor ? parseColorToPptx(txt.backgroundColor, 'FFFFFF', txt.opacity) : null;
          const fontSizePt = Math.max(8, Math.round((txt.fontSize || 24) * 0.75));

          pptxSlide.addText(displayText, {
            x,
            y,
            w,
            h,
            fontFace: txt.fontFamily || 'Arial',
            fontSize: fontSizePt,
            bold: (txt.fontWeight || 400) >= 600,
            italic: Boolean(txt.italic),
            underline: txt.underline ? { style: 'sng' } : undefined,
            align: txt.textAlign || 'left',
            color: colorParsed.hex,
            transparency: colorParsed.transparency,
            fill: bgFill ? { color: bgFill.hex, transparency: bgFill.transparency } : undefined,
            rotate,
            margin: 0,
            valign: 'top',
            wrap: true,
          });
          continue;
        }

        if (el.type === 'rect') {
          const sh = el as ShapeSlideElement;
          const fillParsed = parseColorToPptx(sh.fill, 'E5E7EB', sh.opacity);
          const strokeParsed = parseColorToPptx(sh.stroke, fillParsed.hex, sh.opacity);
          const hasRadius = (sh.borderRadius || 0) > 0;
          const shapeType = hasRadius ? pptx.ShapeType.roundRect : pptx.ShapeType.rect;
          const minDim = Math.max(1, Math.min(sh.width || 1, sh.height || 1));

          pptxSlide.addShape(shapeType, {
            x,
            y,
            w,
            h,
            fill: { color: fillParsed.hex, transparency: fillParsed.transparency },
            line:
              sh.strokeWidth > 0
                ? { color: strokeParsed.hex, width: Math.max(0.5, sh.strokeWidth * 0.75) }
                : { color: fillParsed.hex, transparency: 100 },
            rectRadius: hasRadius ? Math.min(0.5, (sh.borderRadius || 0) / minDim) : undefined,
            rotate,
          });
          continue;
        }

        if (el.type === 'circle') {
          const sh = el as ShapeSlideElement;
          const fillParsed = parseColorToPptx(sh.fill, 'E5E7EB', sh.opacity);
          const strokeParsed = parseColorToPptx(sh.stroke, fillParsed.hex, sh.opacity);

          pptxSlide.addShape(pptx.ShapeType.ellipse, {
            x,
            y,
            w,
            h,
            fill: { color: fillParsed.hex, transparency: fillParsed.transparency },
            line:
              sh.strokeWidth > 0
                ? { color: strokeParsed.hex, width: Math.max(0.5, sh.strokeWidth * 0.75) }
                : { color: fillParsed.hex, transparency: 100 },
            rotate,
          });
          continue;
        }

        if (el.type === 'line' || el.type === 'divider') {
          const sh = el as ShapeSlideElement;
          const lineParsed = parseColorToPptx(sh.fill, 'CBD5E1', sh.opacity);
          pptxSlide.addShape(pptx.ShapeType.line, {
            x,
            y,
            w,
            h: 0,
            line: {
              color: lineParsed.hex,
              width: Math.max(1, (sh.height || sh.strokeWidth || 2) * 0.75),
            },
            rotate,
          });
          continue;
        }

        if (el.type === 'image' || el.type === 'logo') {
          const im = el as ImageSlideElement;
          if (!im.src) continue;
          try {
            if (im.src.startsWith('data:')) {
              pptxSlide.addImage({
                data: im.src,
                x,
                y,
                w,
                h,
                rotate,
              });
            } else if (/^https?:\/\//i.test(im.src)) {
              pptxSlide.addImage({
                path: im.src,
                x,
                y,
                w,
                h,
                rotate,
              });
            }
          } catch {
            // Skip unreachable remote images gracefully so remaining layers still export
          }
          continue;
        }

        if (el.type === 'svg') {
          const sv = el as SvgSlideElement;
          if (!sv.svgContent) continue;
          try {
            const svgDataUrl = `data:image/svg+xml;base64,${utf8ToBase64(sv.svgContent)}`;
            pptxSlide.addImage({
              data: svgDataUrl,
              x,
              y,
              w,
              h,
              rotate,
            });
          } catch {
            // Skip malformed SVG gracefully
          }
        }
      }

      completedIndices.push(slideIndex);
    } catch (err) {
      failedSlides.push({
        slideIndex,
        error: err instanceof Error ? err.message : 'Failed to build PPTX slide',
      });
    }

    await new Promise((r) => setTimeout(r, 8));
  }

  if (completedIndices.length === 0) {
    return { success: false, completedIndices, failedSlides };
  }

  const slug = slugify(filenamePrefix || project.title);
  const outputFilename = `${slug}-canva-editable.pptx`;
  const blob = (await pptx.write({ outputType: 'blob' })) as Blob;
  saveAs(blob, outputFilename);

  try {
    await db.exportHistory.put({
      id: createId('exp'),
      projectId: project.id,
      projectTitle: project.title,
      format: 'pptx',
      slideCount: completedIndices.length,
      width: logicalW,
      height: logicalH,
      createdAt: new Date().toISOString(),
    });
  } catch {
    // non-fatal history log
  }

  onProgress?.({
    current: validIndices.length,
    total: validIndices.length,
    message:
      failedSlides.length > 0
        ? `Completed ${completedIndices.length} slide(s), ${failedSlides.length} failed.`
        : `Completed exporting ${completedIndices.length} editable slide(s) to PPTX.`,
    completedIndices,
    failedSlides,
  });

  return {
    success: failedSlides.length === 0,
    completedIndices,
    failedSlides,
    outputFilename,
  };
}
