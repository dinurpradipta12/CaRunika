import { saveAs } from 'file-saver';
import { toBlob } from 'html-to-image';
import JSZip from 'jszip';
import { blobToDataUrl } from '@/services/assets/assetVaultService';
import { ensureGoogleFontLoaded, hydrateUploadedFonts } from '@/services/fonts/fontService';
import { db } from '@/services/storage/db';
import { getStudioDimensions } from '@/services/studio/carouselStudioEngine';
import type { AssetVaultItem } from '@/types/assetVault';
import type { StudioDeck, StudioSlide } from '@/types/carouselStudio';

function resolveVaultPlaceholders(html: string, urlMap: Record<string, string>): string {
  return html.replace(/vault:\/\/([^\s"'<>]+)/g, (_m, id) => urlMap[id] || '');
}

function buildWatermarkMarkup(deck: StudioDeck): string {
  const wm = deck.watermark;
  if (!wm?.enabled || !wm.imageDataUrl) return '';
  const posStyle =
    wm.position === 'top-left'
      ? 'top:36px;left:36px;'
      : wm.position === 'top-right'
        ? 'top:36px;right:36px;'
        : wm.position === 'top-center'
          ? 'top:64px;left:50%;transform:translateX(-50%);'
          : wm.position === 'bottom-left'
            ? 'bottom:36px;left:36px;'
            : 'bottom:36px;right:36px;';
  return `<img src="${wm.imageDataUrl}" alt="Watermark" style="position:absolute;${posStyle}width:${wm.sizePx}px;opacity:${wm.opacity};pointer-events:none;z-index:20;object-fit:contain;" />`;
}

async function buildAssetDataUrlMap(vaultItems: AssetVaultItem[]): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  for (const item of vaultItems) {
    if (item.kind === 'image') {
      try {
        map[item.id] = await blobToDataUrl(item.blob);
      } catch {
        map[item.id] = item.aiThumbDataUrl;
      }
    }
  }
  return map;
}

async function resolveStudioCustomFontCss(providedCss?: string): Promise<string> {
  if (providedCss && providedCss.trim()) return providedCss;
  try {
    const fonts = await db.fonts.toArray();
    const cssBlocks: string[] = [];
    for (const f of fonts) {
      if (!f.dataUrl) continue;
      const fmt = f.format === 'woff2' ? 'woff2' : f.format === 'otf' ? 'opentype' : 'truetype';
      cssBlocks.push(
        `@font-face { font-family: '${f.family}'; src: url('${f.dataUrl}') format('${fmt}'); font-weight: 100 900; font-display: swap; }`
      );
    }
    return cssBlocks.join('\n');
  } catch {
    return '';
  }
}

export async function renderStudioSlideToPngBlob(
  slide: StudioSlide,
  deck: StudioDeck,
  options: {
    customFontCss?: string;
    vaultItems?: AssetVaultItem[];
  } = {}
): Promise<Blob> {
  const { width, height } = getStudioDimensions(deck.aspectRatio);
  await hydrateUploadedFonts().catch(() => undefined);
  await Promise.allSettled([
    deck.headingFontFamily ? ensureGoogleFontLoaded(deck.headingFontFamily) : Promise.resolve(),
    deck.bodyFontFamily ? ensureGoogleFontLoaded(deck.bodyFontFamily) : Promise.resolve(),
  ]);
  const [urlMap, resolvedFontCss] = await Promise.all([
    buildAssetDataUrlMap(options.vaultItems || []),
    resolveStudioCustomFontCss(options.customFontCss),
  ]);

  // Off-screen wrapper only hides the capture target; the captured node itself
  // has NO offset styles (otherwise the clone renders outside the canvas = blank white).
  const offscreen = document.createElement('div');
  offscreen.style.cssText =
    'position:fixed;left:-99999px;top:0;width:0;height:0;overflow:hidden;pointer-events:none;';

  const stage = document.createElement('div');
  stage.style.cssText = `position:relative;width:${width}px;height:${height}px;overflow:hidden;background:${deck.bgColor};`;

  const resolvedHtml = resolveVaultPlaceholders(slide.html, urlMap);
  stage.innerHTML = `
    <style>
      ${resolvedFontCss}
      * { box-sizing: border-box; }
      ${slide.css}
    </style>
    <div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;">
      ${resolvedHtml}
      ${buildWatermarkMarkup(deck)}
    </div>
  `;

  offscreen.appendChild(stage);
  document.body.appendChild(offscreen);
  try {
    await document.fonts?.ready;
    // Wait for every image (photos, logo) to finish loading/decoding
    await Promise.all(
      Array.from(stage.querySelectorAll('img')).map((img) =>
        img.complete && img.naturalWidth > 0
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              img.onload = () => resolve();
              img.onerror = () => resolve();
            })
      )
    );
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const captureOptions = { width, height, pixelRatio: 1, cacheBust: true };
    // First pass warms up fonts/images inside html-to-image; second pass is the real output.
    await toBlob(stage, captureOptions).catch(() => null);
    const blob = await toBlob(stage, captureOptions);
    if (!blob) throw new Error('Gagal merender PNG.');
    return blob;
  } finally {
    offscreen.remove();
  }
}

export async function renderStudioSlideToJpegDataUrl(
  slide: StudioSlide,
  deck: StudioDeck,
  options: {
    customFontCss?: string;
    vaultItems?: AssetVaultItem[];
    targetWidth?: number;
    quality?: number;
  } = {}
): Promise<string> {
  const blob = await renderStudioSlideToPngBlob(slide, deck, options);
  const pngUrl = await blobToDataUrl(blob);
  const targetWidth = Math.max(320, options.targetWidth || 720);
  const quality = options.quality ?? 0.86;
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = targetWidth / Math.max(1, img.naturalWidth || targetWidth);
      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = Math.max(1, Math.round((img.naturalHeight || targetWidth) * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(pngUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(pngUrl);
    img.src = pngUrl;
  });
}

export async function exportStudioSlideToPng(
  slide: StudioSlide,
  deck: StudioDeck,
  options: { customFontCss?: string; vaultItems?: AssetVaultItem[] } = {}
): Promise<void> {
  const blob = await renderStudioSlideToPngBlob(slide, deck, options);
  const safeName = deck.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'carousel';
  saveAs(blob, `${safeName}-slide-${slide.index + 1}.png`);
}

export async function exportAllStudioSlidesZip(
  deck: StudioDeck,
  options: { customFontCss?: string; vaultItems?: AssetVaultItem[] } = {}
): Promise<void> {
  const zip = new JSZip();
  const safeName = deck.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'carousel';

  for (const slide of deck.slides) {
    const blob = await renderStudioSlideToPngBlob(slide, deck, options);
    zip.file(`${safeName}-slide-${String(slide.index + 1).padStart(2, '0')}.png`, blob);
  }
  zip.file('caption.txt', deck.caption || '');
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  saveAs(zipBlob, `${safeName}-all-slides.zip`);
}

/**
 * Exports a slide with title animation and/or video background to WebM/MP4 via Canvas + MediaRecorder.
 */
export async function exportStudioSlideToVideo(
  slide: StudioSlide,
  deck: StudioDeck,
  options: {
    durationMs?: number;
    vaultItems?: AssetVaultItem[];
  } = {}
): Promise<void> {
  const { width, height } = getStudioDimensions(deck.aspectRatio);
  const durationMs = options.durationMs ?? 5000;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia.');

  const videoAsset = slide.video?.assetId
    ? (options.vaultItems || []).find((i) => i.id === slide.video?.assetId && i.kind === 'video')
    : null;

  let videoEl: HTMLVideoElement | null = null;
  let videoUrl: string | null = null;
  if (videoAsset) {
    videoUrl = URL.createObjectURL(videoAsset.blob);
    videoEl = document.createElement('video');
    videoEl.src = videoUrl;
    videoEl.muted = true;
    videoEl.loop = true;
    videoEl.playsInline = true;
    await videoEl.play().catch(() => {});
  }

  const stream = canvas.captureStream(30);
  const preferredMime = MediaRecorder.isTypeSupported('video/mp4')
    ? 'video/mp4'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';

  const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const donePromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: preferredMime }));
  });

  recorder.start();
  const startAt = performance.now();

  const drawWrapText = (text: string, x: number, y: number, maxWidth: number, lineHeight: number) => {
    const words = text.split(/\s+/);
    let line = '';
    let curY = y;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, curY);
        line = word;
        curY += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, curY);
  };

  await new Promise<void>((resolve) => {
    const tick = (now: number) => {
      const elapsed = now - startAt;
      const progress = Math.min(1, elapsed / durationMs);

      ctx.fillStyle = deck.bgColor;
      ctx.fillRect(0, 0, width, height);

      if (videoEl && videoEl.readyState >= 2) {
        if (slide.video?.mode === 'floating') {
          ctx.drawImage(videoEl, 72, height - 460, width - 144, 340);
        } else {
          ctx.globalAlpha = 0.45;
          ctx.drawImage(videoEl, 0, 0, width, height);
          ctx.globalAlpha = 1;
        }
      }

      // Draw tag pill
      ctx.fillStyle = deck.accentColor;
      ctx.beginPath();
      ctx.roundRect(72, 76, 220, 48, 24);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText((slide.tag || 'INSIGHT').toUpperCase().slice(0, 16), 94, 108);

      // Animated title
      const animProgress = Math.min(1, elapsed / 1400);
      const visibleHeadline =
        slide.titleAnimation === 'typewriter'
          ? slide.headline.slice(0, Math.max(1, Math.floor(slide.headline.length * animProgress)))
          : slide.headline;

      ctx.save();
      if (slide.titleAnimation === 'popIn') {
        const s = 0.85 + 0.15 * Math.min(1, animProgress * 1.4);
        ctx.translate(72, 260);
        ctx.scale(s, s);
        ctx.translate(-72, -260);
      }
      if (slide.titleAnimation === 'highlightSweep') {
        ctx.fillStyle = deck.accentColor;
        ctx.globalAlpha = 0.2;
        ctx.fillRect(68, 210, (width - 136) * animProgress, 180);
        ctx.globalAlpha = 1;
      }

      ctx.fillStyle = deck.textColor;
      ctx.font = `bold 72px "${deck.headingFontFamily}", Georgia, serif`;
      drawWrapText(visibleHeadline, 72, 280, width - 144, 84);
      ctx.restore();

      if (slide.body) {
        ctx.fillStyle = deck.textColor;
        ctx.globalAlpha = Math.min(1, progress * 2.5);
        ctx.font = `32px "${deck.bodyFontFamily}", sans-serif`;
        drawWrapText(slide.body, 72, 620, width - 144, 48);
        ctx.globalAlpha = 1;
      }

      if (elapsed < durationMs) {
        requestAnimationFrame(tick);
      } else {
        resolve();
      }
    };
    requestAnimationFrame(tick);
  });

  recorder.stop();
  const videoBlob = await donePromise;
  if (videoUrl) URL.revokeObjectURL(videoUrl);

  const ext = preferredMime.includes('mp4') ? 'mp4' : 'webm';
  const safeName = deck.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'carousel';
  saveAs(videoBlob, `${safeName}-slide-${slide.index + 1}.${ext}`);
}
