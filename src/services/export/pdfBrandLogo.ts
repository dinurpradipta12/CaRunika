import type { jsPDF } from 'jspdf';
import carouselLogo from '@/carousel-logo.png';

let cachedLogoDataUrl: string | null = null;

export function getCachedCozelPdfLogoDataUrl(): string | null {
  return cachedLogoDataUrl;
}

/**
 * Loads `src/carousel-logo.png` as a PNG base64 Data URL for embedding inside jsPDF documents.
 * Results are cached in memory after the first load.
 */
export async function loadCozelPdfLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;

  if (typeof carouselLogo === 'string' && carouselLogo.startsWith('data:image/')) {
    cachedLogoDataUrl = carouselLogo;
    return cachedLogoDataUrl;
  }

  if (typeof fetch !== 'function' || typeof FileReader === 'undefined' || !carouselLogo) {
    return null;
  }

  try {
    const response = await fetch(carouselLogo);
    if (!response.ok) return null;
    const blob = await response.blob();
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    if (dataUrl && dataUrl.startsWith('data:image/')) {
      cachedLogoDataUrl = dataUrl;
      return cachedLogoDataUrl;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Draws the Cozel square brand logo at the given coordinates when available.
 */
export function drawCozelPdfLogo(
  doc: jsPDF,
  opts: { x: number; y: number; size: number; logoDataUrl?: string | null }
): boolean {
  const dataUrl = opts.logoDataUrl ?? cachedLogoDataUrl;
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return false;
  try {
    doc.addImage(dataUrl, 'PNG', opts.x, opts.y, opts.size, opts.size);
    return true;
  } catch {
    return false;
  }
}
