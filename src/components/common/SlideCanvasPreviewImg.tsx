import { useEffect, useMemo, useState } from 'react';
import type { Slide } from '@/types/project';

const MAX_CACHE_ENTRIES = 48;
const previewDataUrlCache = new Map<string, string>();

function setBoundedCache(key: string, value: string): void {
  if (previewDataUrlCache.has(key)) {
    previewDataUrlCache.delete(key);
  }
  previewDataUrlCache.set(key, value);
  while (previewDataUrlCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = previewDataUrlCache.keys().next().value;
    if (!oldestKey) break;
    previewDataUrlCache.delete(oldestKey);
  }
}

function isJsdomEnv(): boolean {
  return (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    typeof navigator === 'undefined' ||
    /jsdom/i.test(navigator.userAgent || '')
  );
}

export interface SlideCanvasPreviewImgProps {
  slide: Slide;
  logicalWidth: number;
  logicalHeight: number;
  fallbackSvgUrl: string;
  alt: string;
  className?: string;
  previewWidth?: number;
  eager?: boolean;
  draggable?: boolean;
}

export function SlideCanvasPreviewImg({
  slide,
  logicalWidth,
  logicalHeight,
  fallbackSvgUrl,
  alt,
  className,
  previewWidth = 540,
  eager = true,
  draggable,
}: SlideCanvasPreviewImgProps) {
  const cacheKey = useMemo(
    () => `${logicalWidth}x${logicalHeight}@${previewWidth}:${JSON.stringify(slide)}`,
    [slide, logicalWidth, logicalHeight, previewWidth]
  );

  const [renderedUrl, setRenderedUrl] = useState<string | null>(
    () => previewDataUrlCache.get(cacheKey) || null
  );

  useEffect(() => {
    const cached = previewDataUrlCache.get(cacheKey);
    if (cached) {
      setRenderedUrl(cached);
      return;
    }

    setRenderedUrl(null);
    if (!eager || isJsdomEnv()) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      void import('@/features/carousel-editor/canvas/fabricRenderer')
        .then(({ renderSlidePreviewDataUrl }) =>
          renderSlidePreviewDataUrl(slide, logicalWidth, logicalHeight, previewWidth)
        )
        .then((url) => {
          if (cancelled || !url) return;
          setBoundedCache(cacheKey, url);
          setRenderedUrl(url);
        })
        .catch(() => {
          // Keep SVG fallback seamlessly if canvas rendering fails
        });
    }, 40);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [cacheKey, eager, slide, logicalWidth, logicalHeight, previewWidth]);

  return (
    <img
      src={renderedUrl || fallbackSvgUrl}
      alt={alt}
      className={className}
      draggable={draggable}
    />
  );
}
