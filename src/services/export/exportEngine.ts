import { StaticCanvas } from 'fabric';
import { saveAs } from 'file-saver';
import jsPDF from 'jspdf';
import JSZip from 'jszip';
import { renderSlideToFabricCanvas } from '@/features/carousel-editor/canvas/fabricRenderer';
import { exportProjectToPptx } from '@/services/export/pptxExporter';
import { hydrateUploadedFonts } from '@/services/fonts/fontService';
import { db } from '@/services/storage/db';
import type { Project, Slide } from '@/types/project';
import { createId } from '@/utils/id';

export type ExportFormat = 'png' | 'jpg' | 'pdf' | 'zip' | 'pptx';

export interface ExportRequestOptions {
  project: Project;
  slideIndices: number[];
  format: ExportFormat;
  targetWidth: number;
  targetHeight: number;
  jpgQuality?: number; // 0.5 to 1.0
  zipImageFormat?: 'png' | 'jpg';
  includeProjectJsonInZip?: boolean;
  filenamePrefix?: string;
  onProgress?: (progress: {
    current: number;
    total: number;
    message: string;
    completedIndices: number[];
    failedSlides: Array<{ slideIndex: number; error: string }>;
  }) => void;
}

export interface ExportResult {
  success: boolean;
  completedIndices: number[];
  failedSlides: Array<{ slideIndex: number; error: string }>;
  outputFilename?: string;
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'carousel'
  );
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function validateRenderedImageDataUrl(dataUrl: string, format: 'png' | 'jpg'): boolean {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return false;
  if (format === 'png' && !dataUrl.startsWith('data:image/png;base64,')) return false;
  if (format === 'jpg' && !dataUrl.startsWith('data:image/jpeg;base64,')) return false;
  const payload = dataUrl.split(',')[1] || '';
  return payload.length > 64;
}

export async function renderSlideToImageDataUrl(
  slide: Slide,
  logicalWidth: number,
  logicalHeight: number,
  targetWidth: number,
  targetHeight: number,
  format: 'png' | 'jpg',
  jpgQuality = 0.92
): Promise<string> {
  const canvasEl = document.createElement('canvas');
  canvasEl.width = targetWidth;
  canvasEl.height = targetHeight;

  const scaleX = targetWidth / Math.max(logicalWidth, 1);
  const scaleY = targetHeight / Math.max(logicalHeight, 1);
  const renderScale = Math.min(scaleX, scaleY);

  const staticCanvas = new StaticCanvas(canvasEl, {
    width: targetWidth,
    height: targetHeight,
    enableRetinaScaling: false,
  });

  try {
    await renderSlideToFabricCanvas(staticCanvas, slide, logicalWidth, logicalHeight, {
      interactive: false,
      renderScale,
    });

    const dataUrl = staticCanvas.toDataURL({
      format: format === 'jpg' ? 'jpeg' : 'png',
      quality: format === 'jpg' ? Math.max(0.5, Math.min(1, jpgQuality)) : 1,
      multiplier: 1,
    });

    if (!validateRenderedImageDataUrl(dataUrl, format)) {
      throw new Error(`Exported ${format.toUpperCase()} payload failed validation.`);
    }

    return dataUrl;
  } finally {
    staticCanvas.dispose();
  }
}

export async function executeExport(options: ExportRequestOptions): Promise<ExportResult> {
  const {
    project,
    slideIndices,
    format,
    targetWidth,
    targetHeight,
    jpgQuality = 0.92,
    zipImageFormat = 'png',
    includeProjectJsonInZip = true,
    filenamePrefix,
    onProgress,
  } = options;

  const validIndices = Array.from(
    new Set(slideIndices.filter((i) => i >= 0 && i < project.slides.length))
  ).sort((a, b) => a - b);

  if (validIndices.length === 0) {
    throw new Error('Select at least one slide to export.');
  }

  if (format === 'pptx') {
    return exportProjectToPptx(project, {
      slideIndices: validIndices,
      filenamePrefix,
      onProgress,
    });
  }

  await hydrateUploadedFonts();
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font loading timeout
    }
  }

  const slug = slugify(filenamePrefix || project.title);
  const completedIndices: number[] = [];
  const failedSlides: Array<{ slideIndex: number; error: string }> = [];

  const renderFormat: 'png' | 'jpg' =
    format === 'pdf' ? 'jpg' : format === 'zip' ? zipImageFormat : format;

  const renderedSlides: Array<{ slideIndex: number; slide: Slide; dataUrl: string }> = [];

  for (let i = 0; i < validIndices.length; i++) {
    const slideIndex = validIndices[i];
    const slide = project.slides[slideIndex];
    onProgress?.({
      current: i + 1,
      total: validIndices.length,
      message: `Exporting slide ${i + 1} of ${validIndices.length}...`,
      completedIndices: [...completedIndices],
      failedSlides: [...failedSlides],
    });

    try {
      const dataUrl = await renderSlideToImageDataUrl(
        slide,
        project.width,
        project.height,
        targetWidth,
        targetHeight,
        renderFormat,
        jpgQuality
      );
      renderedSlides.push({ slideIndex, slide, dataUrl });
      completedIndices.push(slideIndex);
    } catch (err) {
      failedSlides.push({
        slideIndex,
        error: err instanceof Error ? err.message : 'Failed to render slide',
      });
    }

    // Yield to browser UI thread so progress updates paint smoothly
    await new Promise((r) => setTimeout(r, 10));
  }

  if (renderedSlides.length === 0) {
    return { success: false, completedIndices, failedSlides };
  }

  let outputFilename = '';

  if (format === 'pdf') {
    const orientation = targetWidth > targetHeight ? 'landscape' : 'portrait';
    const doc = new jsPDF({
      orientation,
      unit: 'px',
      format: [targetWidth, targetHeight],
      hotfixes: ['px_scaling'],
    });
    renderedSlides.forEach((item, idx) => {
      if (idx > 0) doc.addPage([targetWidth, targetHeight], orientation);
      doc.addImage(item.dataUrl, 'JPEG', 0, 0, targetWidth, targetHeight, undefined, 'FAST');
    });
    const pdfBlob = doc.output('blob');
    outputFilename = `${slug}-${targetWidth}x${targetHeight}.pdf`;
    saveAs(pdfBlob, outputFilename);
  } else if (format === 'zip' || renderedSlides.length > 1) {
    const zip = new JSZip();
    const ext = renderFormat === 'jpg' ? 'jpg' : 'png';
    renderedSlides.forEach((item) => {
      const num = String(item.slideIndex + 1).padStart(2, '0');
      zip.file(`${slug}-slide-${num}-${item.slide.layout}.${ext}`, dataUrlToBytes(item.dataUrl));
    });
    if (includeProjectJsonInZip) {
      zip.file(
        `${slug}-project.json`,
        JSON.stringify(
          {
            project: {
              title: project.title,
              platform: project.platform,
              aspectRatio: project.aspectRatio,
              brandId: project.brandId,
              totalSlides: project.slides.length,
            },
            slides: project.slides.map((s) => ({
              id: s.id,
              type: s.type,
              headline: s.headline,
              body: s.body,
              supportingText: s.supportingText,
              visualDirection: s.visualDirection,
              imagePrompt: s.imagePrompt,
              layout: s.layout,
              background: s.background,
            })),
          },
          null,
          2
        )
      );
    }
    const zipBlob = await zip.generateAsync({
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
    outputFilename = `${slug}-${targetWidth}x${targetHeight}.zip`;
    saveAs(zipBlob, outputFilename);
  } else {
    const single = renderedSlides[0];
    const num = String(single.slideIndex + 1).padStart(2, '0');
    const ext = renderFormat === 'jpg' ? 'jpg' : 'png';
    outputFilename = `${slug}-slide-${num}-${targetWidth}x${targetHeight}.${ext}`;
    const bytes = dataUrlToBytes(single.dataUrl);
    const mime = renderFormat === 'jpg' ? 'image/jpeg' : 'image/png';
    saveAs(new Blob([bytes.buffer as ArrayBuffer], { type: mime }), outputFilename);
  }

  try {
    await db.exportHistory.put({
      id: createId('exp'),
      projectId: project.id,
      projectTitle: project.title,
      format: format === 'zip' || (renderedSlides.length > 1 && format !== 'pdf') ? 'zip' : format,
      slideCount: renderedSlides.length,
      width: targetWidth,
      height: targetHeight,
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
        : `Completed exporting ${completedIndices.length} slide(s).`,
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

export async function exportBatchProjectsToZip(
  projects: Project[],
  onProgress?: (msg: string) => void
): Promise<string> {
  await hydrateUploadedFonts();
  const zip = new JSZip();

  for (let pIdx = 0; pIdx < projects.length; pIdx++) {
    const proj = projects[pIdx];
    const folder = zip.folder(`${String(pIdx + 1).padStart(2, '0')}-${slugify(proj.title)}`) || zip;
    for (let sIdx = 0; sIdx < proj.slides.length; sIdx++) {
      onProgress?.(`Rendering "${proj.title}" — slide ${sIdx + 1}/${proj.slides.length}`);
      const dataUrl = await renderSlideToImageDataUrl(
        proj.slides[sIdx],
        proj.width,
        proj.height,
        proj.width,
        proj.height,
        'png'
      );
      folder.file(`slide-${String(sIdx + 1).padStart(2, '0')}.png`, dataUrlToBytes(dataUrl));
      await new Promise((r) => setTimeout(r, 5));
    }
  }

  onProgress?.('Packaging batch ZIP archive...');
  const blob = await zip.generateAsync({ type: 'blob' });
  const filename = `carousel-batch-${projects.length}-projects.zip`;
  saveAs(blob, filename);
  return filename;
}
