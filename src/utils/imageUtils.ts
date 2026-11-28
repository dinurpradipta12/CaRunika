export async function compressImageFile(
  file: File,
  maxDimension = 1600,
  quality = 0.86
): Promise<{ dataUrl: string; width: number; height: number; mimeType: string }> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read image file'));
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  if (file.type === 'image/svg+xml') {
    return { dataUrl: rawUrl, width: 800, height: 800, mimeType: file.type };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
      const targetW = Math.max(1, Math.round(img.width * scale));
      const targetH = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl: rawUrl, width: img.width, height: img.height, mimeType: file.type || 'image/png' });
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const outputMime =
        file.type === 'image/png' || file.type === 'image/webp' ? 'image/png' : 'image/jpeg';
      const compressed = canvas.toDataURL(outputMime, quality);
      resolve({
        dataUrl: compressed,
        width: targetW,
        height: targetH,
        mimeType: outputMime,
      });
    };
    img.onerror = () => resolve({ dataUrl: rawUrl, width: 1080, height: 1080, mimeType: file.type || 'image/png' });
    img.src = rawUrl;
  });
}

export async function readBrandLogoFile(
  file: File,
  maxDimension = 640
): Promise<{ dataUrl: string; width: number; height: number; mimeType: string }> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read logo file'));
    };
    reader.onerror = () => reject(new Error('Failed to read logo file'));
    reader.readAsDataURL(file);
  });

  if (file.type === 'image/svg+xml') {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () =>
        resolve({
          dataUrl: rawUrl,
          width: Math.max(1, img.naturalWidth || img.width || 320),
          height: Math.max(1, img.naturalHeight || img.height || 120),
          mimeType: file.type,
        });
      img.onerror = () => resolve({ dataUrl: rawUrl, width: 320, height: 120, mimeType: file.type });
      img.src = rawUrl;
    });
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const natW = Math.max(1, img.naturalWidth || img.width || 320);
      const natH = Math.max(1, img.naturalHeight || img.height || 120);
      const scale = Math.min(1, maxDimension / Math.max(natW, natH, 1));
      const targetW = Math.max(1, Math.round(natW * scale));
      const targetH = Math.max(1, Math.round(natH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl: rawUrl, width: natW, height: natH, mimeType: file.type || 'image/png' });
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const outputMime = 'image/png';
      resolve({
        dataUrl: canvas.toDataURL(outputMime, 0.92),
        width: targetW,
        height: targetH,
        mimeType: outputMime,
      });
    };
    img.onerror = () =>
      resolve({ dataUrl: rawUrl, width: 320, height: 120, mimeType: file.type || 'image/png' });
    img.src = rawUrl;
  });
}

export async function extractPaletteFromImage(dataUrl: string, count = 5): Promise<string[]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 48;
      canvas.height = 48;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(['#1F2933', '#2F5D50', '#F8F7F4']);
        return;
      }
      ctx.drawImage(img, 0, 0, 48, 48);
      const data = ctx.getImageData(0, 0, 48, 48).data;
      const buckets = new Map<string, number>();

      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        // Quantize RGB into coarse 32-step buckets to group dominant colors cleanly
        const r = Math.min(255, Math.round(data[i] / 32) * 32);
        const g = Math.min(255, Math.round(data[i + 1] / 32) * 32);
        const b = Math.min(255, Math.round(data[i + 2] / 32) * 32);
        const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
        buckets.set(hex, (buckets.get(hex) || 0) + 1);
      }

      const sorted = Array.from(buckets.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, count)
        .map(([hex]) => hex);

      resolve(sorted.length > 0 ? sorted : ['#1F2933', '#2F5D50', '#F8F7F4']);
    };
    img.onerror = () => resolve(['#1F2933', '#2F5D50', '#F8F7F4']);
    img.src = dataUrl;
  });
}
