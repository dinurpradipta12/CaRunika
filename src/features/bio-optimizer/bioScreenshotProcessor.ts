/**
 * Reads an uploaded profile screenshot and, for full-height mobile captures,
 * smart-crops to the profile bio header while keeping crisp high-DPI text
 * for accurate AI Vision OCR.
 */
export function cropAndCompressBioScreenshot(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar screenshot.'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('File gambar kosong.'));
        return;
      }

      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        const srcW = img.width || 1;
        const srcH = img.height || 1;
        const aspectRatioHtoW = srcH / srcW;

        const isTallMobileFullScreen = aspectRatioHtoW > 1.38;
        const sy = isTallMobileFullScreen ? Math.round(srcH * 0.032) : 0;
        const sh = isTallMobileFullScreen
          ? Math.min(srcH - sy, Math.round(srcW * 1.15))
          : srcH;

        const maxDim = 1440;
        const scale = Math.min(1, maxDim / Math.max(srcW, sh));
        const outW = Math.max(1, Math.round(srcW * scale));
        const outH = Math.max(1, Math.round(sh * scale));

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, sy, srcW, sh, 0, 0, outW, outH);
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.94));
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Extracts the first image file from a clipboard paste event payload, if present.
 */
export function extractImageFileFromClipboard(
  items: DataTransferItemList | undefined | null
): File | null {
  if (!items) return null;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  return null;
}
