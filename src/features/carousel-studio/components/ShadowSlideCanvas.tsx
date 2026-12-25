import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Lock,
  Pencil,
  RotateCw,
  Trash2,
  Unlock,
} from 'lucide-react';
import { hydrateUploadedFonts } from '@/services/fonts/fontService';
import {
  formatElementTransform,
  getStudioDimensions,
  parseElementTransform,
  updateSlideElementStyle,
} from '@/services/studio/carouselStudioEngine';
import type { AssetVaultItem } from '@/types/assetVault';
import type { StudioDeck, StudioSlide } from '@/types/carouselStudio';

const TITLE_ANIM_CSS = `
@keyframes csTypewriter {
  from { clip-path: inset(0 100% 0 0); }
  to { clip-path: inset(0 0 0 0); }
}
@keyframes csPopIn {
  0% { opacity: 0; transform: scale(0.88) translateY(14px); }
  100% { opacity: 1; transform: scale(1) translateY(0); }
}
@keyframes csHighlightSweep {
  0% { background-size: 0% 100%; }
  100% { background-size: 100% 100%; }
}
`;

type SelectionBoxRect = {
  left: number;
  top: number;
  width: number;
  height: number;
  locked: boolean;
  isImage: boolean;
};

type TransformMode = 'nw' | 'ne' | 'se' | 'sw' | 'w' | 'e' | 'rotate';

function isNonTextEl(el: HTMLElement): boolean {
  return (
    el.tagName === 'IMG' ||
    el.tagName.toLowerCase() === 'svg' ||
    el.getAttribute('data-cs-ornament') === 'true'
  );
}

function extractMediaIdsKey(html: string, videoAssetId?: string): string {
  const ids = new Set<string>();
  const re = /vault:\/\/([^\s"'<>]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    if (m[1]) ids.add(m[1]);
  }
  if (videoAssetId) ids.add(videoAssetId);
  return Array.from(ids).sort().join(',');
}

export function ShadowSlideCanvas({
  deck,
  slide,
  vaultItems = [],
  selectedElId,
  onSelectEl,
  onChangeSlideHtml,
  onDuplicateEl,
  onDeleteEl,
  onToggleLockEl,
  onReorderEl,
  interactive = true,
  compact = false,
  loading = false,
  loadingLabel = 'Memproses desain slide...',
}: {
  deck: StudioDeck;
  slide: StudioSlide;
  vaultItems?: AssetVaultItem[];
  customFontCss?: string;
  selectedElId?: string | null;
  onSelectEl?: (elId: string | null) => void;
  onChangeSlideHtml?: (nextHtml: string) => void;
  onDuplicateEl?: (elId: string) => void;
  onDeleteEl?: (elId: string) => void;
  onToggleLockEl?: (elId: string) => void;
  onReorderEl?: (elId: string, dir: 'up' | 'down') => void;
  interactive?: boolean;
  compact?: boolean;
  loading?: boolean;
  loadingLabel?: string;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const shadowHostRef = useRef<HTMLDivElement | null>(null);
  const shadowRootRef = useRef<ShadowRoot | null>(null);

  const [scale, setScale] = useState(0.35);
  const [blobUrlMap, setBlobUrlMap] = useState<Record<string, string>>({});
  const [selectedBox, setSelectedBox] = useState<SelectionBoxRect | null>(null);
  const [snapGuides, setSnapGuides] = useState<{ vertical?: boolean; horizontal?: boolean }>({});
  const [isEditingText, setIsEditingText] = useState(false);
  const [isVisible, setIsVisible] = useState(!compact);

  // Lazy-mount offscreen compact thumbnails so Pipeline/Studio Home stay snappy
  useEffect(() => {
    if (!compact || isVisible) return;
    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '240px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [compact, isVisible]);

  // Refs to prevent Shadow DOM teardown and stale closures during drag/resize/select
  const scaleRef = useRef(scale);
  const slideHtmlRef = useRef(slide.html);
  const onSelectElRef = useRef(onSelectEl);
  const onChangeSlideHtmlRef = useRef(onChangeSlideHtml);
  const lastCommittedHtmlRef = useRef<string | null>(null);
  const lastRenderMetaKeyRef = useRef<string>('');

  scaleRef.current = scale;
  slideHtmlRef.current = slide.html;
  onSelectElRef.current = onSelectEl;
  onChangeSlideHtmlRef.current = onChangeSlideHtml;

  const dims = getStudioDimensions(deck.aspectRatio);

  // Stable media IDs key so moving/editing text NEVER revokes photo blob URLs
  const mediaIdsKey = useMemo(
    () => extractMediaIdsKey(slide.html, slide.video?.assetId),
    [slide.html, slide.video?.assetId]
  );

  // Create lightweight thumbnail URLs for compact cards & full-res object URLs only for active canvas
  useEffect(() => {
    if (compact && !isVisible) return;
    const neededIds = new Set(mediaIdsKey ? mediaIdsKey.split(',') : []);
    const createdUrls: string[] = [];
    const nextMap: Record<string, string> = {};
    for (const item of vaultItems) {
      if (!neededIds.has(item.id)) continue;
      if (compact && item.aiThumbDataUrl) {
        nextMap[item.id] = item.aiThumbDataUrl;
      } else if (item.blob instanceof Blob) {
        const u = URL.createObjectURL(item.blob);
        createdUrls.push(u);
        nextMap[item.id] = u;
      } else {
        nextMap[item.id] = item.aiThumbDataUrl || '';
      }
    }
    setBlobUrlMap(nextMap);
    return () => {
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [vaultItems, mediaIdsKey, compact, isVisible]);

  // Responsive scaling inside container
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const calc = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const pad = compact ? 0 : 28;
      const s = Math.min((rect.width - pad) / dims.width, (rect.height - pad) / dims.height);
      setScale(Math.max(0.08, s));
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [dims.width, dims.height, compact]);

  // Measure selected element bounding box relative to stage wrapper
  const measureSelectedBox = useCallback(() => {
    if (!interactive || !selectedElId || !shadowRootRef.current || !stageRef.current) {
      setSelectedBox(null);
      return;
    }
    const target = shadowRootRef.current.querySelector(
      `[data-cs-el="${selectedElId}"]`
    ) as HTMLElement | null;
    if (!target || target.style.display === 'none') {
      setSelectedBox(null);
      return;
    }
    const stageRect = stageRef.current.getBoundingClientRect();
    const elRect = target.getBoundingClientRect();
    if (elRect.width <= 0 && elRect.height <= 0) {
      setSelectedBox(null);
      return;
    }
    setSelectedBox({
      left: elRect.left - stageRect.left,
      top: elRect.top - stageRect.top,
      width: elRect.width,
      height: elRect.height,
      locked: target.getAttribute('data-cs-locked') === 'true',
      isImage: isNonTextEl(target),
    });
  }, [interactive, selectedElId]);

  const measureSelectedBoxRef = useRef(measureSelectedBox);
  measureSelectedBoxRef.current = measureSelectedBox;

  const startInlineEdit = useCallback((elId: string, selectAll = false) => {
    const target = shadowRootRef.current?.querySelector(
      `[data-cs-el="${elId}"]`
    ) as HTMLElement | null;
    if (!target || isNonTextEl(target) || target.getAttribute('data-cs-locked') === 'true') {
      return;
    }
    setIsEditingText(true);
    target.setAttribute('contenteditable', 'true');
    target.focus();

    if (selectAll) {
      try {
        const range = document.createRange();
        range.selectNodeContents(target);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      } catch {
        // ignore selection issues in shadow DOM
      }
    }

    const finish = (commit: boolean) => {
      target.removeAttribute('contenteditable');
      target.removeEventListener('keydown', onKeyDown);
      setIsEditingText(false);
      if (commit) {
        const nextText = target.textContent || '';
        const nextHtml = updateSlideElementStyle(slideHtmlRef.current, elId, { text: nextText });
        lastCommittedHtmlRef.current = nextHtml;
        onChangeSlideHtmlRef.current?.(nextHtml);
      }
    };

    const onKeyDown = (ke: Event) => {
      const e = ke as KeyboardEvent;
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        target.blur();
        finish(false);
      }
    };

    target.addEventListener('keydown', onKeyDown);
    target.addEventListener('blur', () => finish(true), { once: true });
  }, []);

  const startInlineEditRef = useRef(startInlineEdit);
  startInlineEditRef.current = startInlineEdit;

  const watermarkKey = JSON.stringify(deck.watermark || null);
  const videoKey = JSON.stringify(slide.video || null);
  const renderMetaKey = `${slide.id}|${dims.width}x${dims.height}|${mediaIdsKey}|${watermarkKey}|${videoKey}|${slide.titleAnimation}|${deck.accentColor}|${deck.headingFontFamily}|${deck.bodyFontFamily}|${slide.css}|${interactive}`;

  // Ensure uploaded custom fonts are registered on the host document (Shadow DOM inherits them cleanly)
  useEffect(() => {
    void hydrateUploadedFonts().then(() => {
      void document.fonts?.ready.then(() => {
        measureSelectedBoxRef.current();
      });
    });
  }, []);

  // Mount & sync Shadow DOM content WITHOUT rebuilding on selection, scale, or self-committed drags
  useEffect(() => {
    if (compact && !isVisible) return;
    const host = shadowHostRef.current;
    if (!host) return;
    if (!shadowRootRef.current) {
      shadowRootRef.current = host.attachShadow({ mode: 'open' });
    }
    const shadow = shadowRootRef.current;

    const sameMeta = lastRenderMetaKeyRef.current === renderMetaKey;
    const isSelfCommit = sameMeta && lastCommittedHtmlRef.current === slide.html;
    if (isSelfCommit) {
      lastCommittedHtmlRef.current = null;
      const raf = requestAnimationFrame(() => measureSelectedBoxRef.current());
      return () => cancelAnimationFrame(raf);
    }

    lastRenderMetaKeyRef.current = renderMetaKey;
    lastCommittedHtmlRef.current = null;

    const resolvedHtml = slide.html.replace(
      /vault:\/\/([^\s"'<>]+)/g,
      (_m, id) => blobUrlMap[id] || vaultItems.find((i) => i.id === id)?.aiThumbDataUrl || ''
    );

    const videoItem = slide.video?.assetId
      ? vaultItems.find((i) => i.id === slide.video?.assetId && i.kind === 'video')
      : null;
    const videoUrl = videoItem ? blobUrlMap[videoItem.id] : '';

    const videoMarkup =
      videoUrl && slide.video
        ? `<video src="${videoUrl}" autoplay muted loop playsinline style="${
            slide.video.mode === 'full'
              ? 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.42;z-index:0;pointer-events:none;'
              : 'position:absolute;right:56px;bottom:108px;width:360px;height:240px;object-fit:cover;border-radius:20px;box-shadow:0 16px 36px rgba(0,0,0,0.28);z-index:5;pointer-events:none;'
          }"></video>`
        : '';

    const wm = deck.watermark;
    const wmPosStyle =
      wm?.position === 'top-left'
        ? 'top:36px;left:36px;'
        : wm?.position === 'top-right'
          ? 'top:36px;right:36px;'
          : wm?.position === 'top-center'
            ? 'top:64px;left:50%;transform:translateX(-50%);'
            : wm?.position === 'bottom-left'
              ? 'bottom:36px;left:36px;'
              : 'bottom:36px;right:36px;';

    const wmMarkup =
      wm?.enabled && wm.imageDataUrl
        ? `<img src="${wm.imageDataUrl}" alt="Watermark" style="position:absolute;${wmPosStyle}width:${wm.sizePx}px;opacity:${wm.opacity};pointer-events:none;z-index:20;object-fit:contain;" />`
        : '';

    const animRule =
      slide.titleAnimation === 'typewriter'
        ? '[data-cs-title] { animation: csTypewriter 1.4s steps(30, end) both; }'
        : slide.titleAnimation === 'popIn'
          ? '[data-cs-title] { animation: csPopIn 0.7s cubic-bezier(0.22,1,0.36,1) both; }'
          : slide.titleAnimation === 'highlightSweep'
            ? `[data-cs-title] { background-image: linear-gradient(transparent 62%, ${deck.accentColor}44 62%); background-repeat: no-repeat; animation: csHighlightSweep 1s ease-out both; }`
            : '';

    shadow.innerHTML = `
      <style>
        ${TITLE_ANIM_CSS}
        :host { display:block; width:${dims.width}px; height:${dims.height}px; }
        * { box-sizing: border-box; }
        ${slide.css}
        ${animRule}
        ${
          interactive
            ? `[data-cs-el] { cursor: pointer; }
               [data-cs-el]:hover { outline: 2px dashed rgba(36,82,69,0.65); outline-offset: 4px; }
               [data-cs-el][contenteditable="true"] { outline: 3px solid var(--editorial-highlight, #245245) !important; outline-offset: 6px; cursor: text; }
               [data-cs-el][data-cs-locked="true"] { cursor: default; }`
            : ''
        }
      </style>
      <div style="position:relative;width:${dims.width}px;height:${dims.height}px;overflow:hidden;">
        ${videoMarkup}
        ${resolvedHtml}
        ${wmMarkup}
      </div>
    `;

    const raf = requestAnimationFrame(() => measureSelectedBoxRef.current());
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => measureSelectedBoxRef.current());
    }
    return () => cancelAnimationFrame(raf);
  }, [
    slide.html,
    slide.id,
    slide.css,
    slide.titleAnimation,
    slide.video,
    deck.accentColor,
    deck.watermark,
    deck.headingFontFamily,
    deck.bodyFontFamily,
    dims.width,
    dims.height,
    blobUrlMap,
    vaultItems,
    interactive,
    renderMetaKey,
    compact,
    isVisible,
  ]);

  // Bind pointer/click/dblclick listeners ONCE per ShadowRoot (reads fresh values via refs)
  useEffect(() => {
    if (!interactive) return;
    const host = shadowHostRef.current;
    if (!host) return;
    if (!shadowRootRef.current) {
      shadowRootRef.current = host.attachShadow({ mode: 'open' });
    }
    const shadow = shadowRootRef.current;

    const handleClick = (ev: Event) => {
      const target = (ev.target as HTMLElement | null)?.closest?.('[data-cs-el]') as HTMLElement | null;
      if (target) {
        ev.stopPropagation();
        onSelectElRef.current?.(target.getAttribute('data-cs-el'));
      } else {
        onSelectElRef.current?.(null);
      }
    };

    const handleDblClick = (ev: Event) => {
      const target = (ev.target as HTMLElement | null)?.closest?.('[data-cs-el]') as HTMLElement | null;
      if (!target || isNonTextEl(target)) return;
      ev.stopPropagation();
      const elId = target.getAttribute('data-cs-el');
      if (elId) startInlineEditRef.current(elId, false);
    };

    let dragState: {
      elId: string;
      startX: number;
      startY: number;
      base: { x: number; y: number; rotate: number; scale: number };
      startCenterX: number;
      startCenterY: number;
      el: HTMLElement;
    } | null = null;

    const handlePointerDown = (ev: Event) => {
      const pe = ev as PointerEvent;
      if (pe.button !== 0) return;
      const target = (pe.target as HTMLElement | null)?.closest?.('[data-cs-el]') as HTMLElement | null;
      if (
        !target ||
        target.getAttribute('contenteditable') === 'true' ||
        target.getAttribute('data-cs-locked') === 'true'
      ) {
        return;
      }
      const elId = target.getAttribute('data-cs-el');
      if (!elId || !stageRef.current) return;
      onSelectElRef.current?.(elId);
      const curScale = scaleRef.current;
      const stageRect = stageRef.current.getBoundingClientRect();
      const elRect = target.getBoundingClientRect();
      dragState = {
        elId,
        startX: pe.clientX,
        startY: pe.clientY,
        base: parseElementTransform(target.style.transform || ''),
        startCenterX: (elRect.left - stageRect.left + elRect.width / 2) / curScale,
        startCenterY: (elRect.top - stageRect.top + elRect.height / 2) / curScale,
        el: target,
      };
    };

    const handlePointerMove = (ev: PointerEvent) => {
      if (!dragState) return;
      const curScale = scaleRef.current;
      let dx = Math.round((ev.clientX - dragState.startX) / curScale);
      let dy = Math.round((ev.clientY - dragState.startY) / curScale);
      if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return;

      const nextCenterX = dragState.startCenterX + dx;
      const nextCenterY = dragState.startCenterY + dy;
      const snapV = Math.abs(nextCenterX - dims.width / 2) <= 12;
      const snapH = Math.abs(nextCenterY - dims.height / 2) <= 12;
      if (snapV) dx = Math.round(dims.width / 2 - dragState.startCenterX);
      if (snapH) dy = Math.round(dims.height / 2 - dragState.startCenterY);
      setSnapGuides({ vertical: snapV, horizontal: snapH });

      dragState.el.style.transform = formatElementTransform({
        ...dragState.base,
        x: dragState.base.x + dx,
        y: dragState.base.y + dy,
      });
      measureSelectedBoxRef.current();
    };

    const handlePointerUp = (ev: PointerEvent) => {
      if (!dragState) return;
      const curScale = scaleRef.current;
      let dx = Math.round((ev.clientX - dragState.startX) / curScale);
      let dy = Math.round((ev.clientY - dragState.startY) / curScale);
      const { elId, base, startCenterX, startCenterY } = dragState;
      dragState = null;
      setSnapGuides({});
      if (Math.abs(dx) >= 3 || Math.abs(dy) >= 3) {
        if (Math.abs(startCenterX + dx - dims.width / 2) <= 12) {
          dx = Math.round(dims.width / 2 - startCenterX);
        }
        if (Math.abs(startCenterY + dy - dims.height / 2) <= 12) {
          dy = Math.round(dims.height / 2 - startCenterY);
        }
        const nextHtml = updateSlideElementStyle(slideHtmlRef.current, elId, {
          x: base.x + dx,
          y: base.y + dy,
          rotate: base.rotate,
          scale: base.scale,
        });
        lastCommittedHtmlRef.current = nextHtml;
        onChangeSlideHtmlRef.current?.(nextHtml);
      }
    };

    shadow.addEventListener('click', handleClick);
    shadow.addEventListener('dblclick', handleDblClick);
    shadow.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);

    return () => {
      shadow.removeEventListener('click', handleClick);
      shadow.removeEventListener('dblclick', handleDblClick);
      shadow.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [interactive, dims.width, dims.height]);

  // Re-measure box when scale or selection changes
  useEffect(() => {
    measureSelectedBox();
  }, [scale, selectedElId, measureSelectedBox]);

  // Corner scale, side width resize, and rotation handles
  const beginTransformHandle = (mode: TransformMode) => (ev: ReactPointerEvent<HTMLElement>) => {
    ev.stopPropagation();
    ev.preventDefault();
    if (!selectedElId || !shadowRootRef.current || !stageRef.current) return;
    const target = shadowRootRef.current.querySelector(
      `[data-cs-el="${selectedElId}"]`
    ) as HTMLElement | null;
    if (!target || target.getAttribute('data-cs-locked') === 'true') return;

    const stageRect = stageRef.current.getBoundingClientRect();
    const elRect = target.getBoundingClientRect();
    const centerX = elRect.left + elRect.width / 2;
    const centerY = elRect.top + elRect.height / 2;
    const base = parseElementTransform(target.style.transform || '');
    const startDist = Math.max(12, Math.hypot(ev.clientX - centerX, ev.clientY - centerY));
    const startAngle = Math.atan2(ev.clientY - centerY, ev.clientX - centerX);
    const startWidthLogical = Math.max(120, elRect.width / scaleRef.current);
    const startClientX = ev.clientX;
    let latestPatch: Parameters<typeof updateSlideElementStyle>[2] | null = null;

    const onMove = (me: PointerEvent) => {
      if (mode === 'rotate') {
        const curAngle = Math.atan2(me.clientY - centerY, me.clientX - centerX);
        let deg = base.rotate + ((curAngle - startAngle) * 180) / Math.PI;
        if (me.shiftKey) deg = Math.round(deg / 15) * 15;
        target.style.transform = formatElementTransform({ ...base, rotate: deg });
        latestPatch = { x: base.x, y: base.y, rotate: deg, scale: base.scale };
      } else if (mode === 'w' || mode === 'e') {
        const delta = ((me.clientX - startClientX) / scaleRef.current) * (mode === 'e' ? 2 : -2);
        const maxW = Math.max(120, dims.width - 40);
        const nextW = Math.round(Math.max(120, Math.min(maxW, startWidthLogical + delta)));
        target.style.width = `${nextW}px`;
        latestPatch = { width: `${nextW}px` };
      } else {
        const curDist = Math.max(12, Math.hypot(me.clientX - centerX, me.clientY - centerY));
        const nextScale = Math.max(0.25, Math.min(3, base.scale * (curDist / startDist)));
        target.style.transform = formatElementTransform({ ...base, scale: nextScale });
        latestPatch = { x: base.x, y: base.y, rotate: base.rotate, scale: nextScale };
      }
      const updatedRect = target.getBoundingClientRect();
      setSelectedBox({
        left: updatedRect.left - stageRect.left,
        top: updatedRect.top - stageRect.top,
        width: updatedRect.width,
        height: updatedRect.height,
        locked: false,
        isImage: isNonTextEl(target),
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (latestPatch) {
        const nextHtml = updateSlideElementStyle(slideHtmlRef.current, selectedElId, latestPatch);
        lastCommittedHtmlRef.current = nextHtml;
        onChangeSlideHtmlRef.current?.(nextHtml);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const stageW = Math.round(dims.width * scale);
  const stageH = Math.round(dims.height * scale);
  const toolbarBelow = selectedBox ? selectedBox.top < 44 : false;

  return (
    <div
      ref={wrapRef}
      onClick={() => {
        if (interactive) onSelectEl?.(null);
      }}
      className="relative flex h-full w-full items-center justify-center overflow-hidden"
      style={compact ? { contentVisibility: 'auto' } : undefined}
    >
      <div
        ref={stageRef}
        className={
          compact
            ? 'relative overflow-hidden'
            : 'relative overflow-hidden rounded-xl border border-[var(--border-color)] shadow-lg'
        }
        style={{
          width: stageW,
          height: stageH,
        }}
      >
        <div
          ref={shadowHostRef}
          style={{
            width: dims.width,
            height: dims.height,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        />

        {/* Smart Center Snap Guides */}
        {interactive && snapGuides.vertical ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-1/2 z-20 w-px -translate-x-1/2 border-l border-dashed border-[var(--editorial-highlight)]"
          />
        ) : null}
        {interactive && snapGuides.horizontal ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-1/2 z-20 h-px -translate-y-1/2 border-t border-dashed border-[var(--editorial-highlight)]"
          />
        ) : null}

        {/* Interactive Transform Selection Box & Handles */}
        {interactive && selectedElId && selectedBox && !loading && !isEditingText ? (
          <div
            className="pointer-events-none absolute z-20 border-2 border-[var(--editorial-highlight)]"
            style={{
              left: selectedBox.left,
              top: selectedBox.top,
              width: selectedBox.width,
              height: selectedBox.height,
            }}
          >
            {!selectedBox.locked ? (
              <>
                <div className="pointer-events-none absolute -top-6 left-1/2 h-6 w-px -translate-x-1/2 bg-[var(--editorial-highlight)]" />
                <button
                  type="button"
                  onPointerDown={beginTransformHandle('rotate')}
                  title="Putar (Shift untuk kelipatan 15°)"
                  className="pointer-events-auto absolute -top-8 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full border border-[var(--editorial-highlight)] bg-[var(--surface-primary)] text-[var(--editorial-highlight)] shadow-sm cursor-grab active:cursor-grabbing"
                >
                  <RotateCw className="h-2.5 w-2.5" />
                </button>

                <button
                  type="button"
                  aria-label="Skala kiri atas"
                  onPointerDown={beginTransformHandle('nw')}
                  className="pointer-events-auto absolute -left-1.5 -top-1.5 h-3 w-3 rounded-xs border border-[var(--editorial-highlight)] bg-white shadow-xs cursor-nwse-resize"
                />
                <button
                  type="button"
                  aria-label="Skala kanan atas"
                  onPointerDown={beginTransformHandle('ne')}
                  className="pointer-events-auto absolute -right-1.5 -top-1.5 h-3 w-3 rounded-xs border border-[var(--editorial-highlight)] bg-white shadow-xs cursor-nesw-resize"
                />
                <button
                  type="button"
                  aria-label="Skala kanan bawah"
                  onPointerDown={beginTransformHandle('se')}
                  className="pointer-events-auto absolute -bottom-1.5 -right-1.5 h-3 w-3 rounded-xs border border-[var(--editorial-highlight)] bg-white shadow-xs cursor-nwse-resize"
                />
                <button
                  type="button"
                  aria-label="Skala kiri bawah"
                  onPointerDown={beginTransformHandle('sw')}
                  className="pointer-events-auto absolute -bottom-1.5 -left-1.5 h-3 w-3 rounded-xs border border-[var(--editorial-highlight)] bg-white shadow-xs cursor-nesw-resize"
                />

                <button
                  type="button"
                  aria-label="Ubah lebar kiri"
                  onPointerDown={beginTransformHandle('w')}
                  className="pointer-events-auto absolute -left-1.5 top-1/2 h-4 w-2.5 -translate-y-1/2 rounded-full border border-[var(--editorial-highlight)] bg-white shadow-xs cursor-ew-resize"
                />
                <button
                  type="button"
                  aria-label="Ubah lebar kanan"
                  onPointerDown={beginTransformHandle('e')}
                  className="pointer-events-auto absolute -right-1.5 top-1/2 h-4 w-2.5 -translate-y-1/2 rounded-full border border-[var(--editorial-highlight)] bg-white shadow-xs cursor-ew-resize"
                />
              </>
            ) : null}

            {/* Floating Quick Action Toolbar */}
            <div
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              className="pointer-events-auto absolute left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)]/95 px-1.5 py-1 text-[10px] font-medium text-[var(--text-primary)] shadow-lg backdrop-blur-md whitespace-nowrap"
              style={toolbarBelow ? { top: 'calc(100% + 10px)' } : { bottom: 'calc(100% + 36px)' }}
            >
              {!selectedBox.isImage && !selectedBox.locked ? (
                <button
                  type="button"
                  onClick={() => startInlineEdit(selectedElId, true)}
                  title="Edit teks langsung"
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 hover:bg-[var(--surface-secondary)] cursor-pointer"
                >
                  <Pencil className="h-3 w-3" />
                  <span>Edit</span>
                </button>
              ) : null}
              {onDuplicateEl ? (
                <button
                  type="button"
                  onClick={() => onDuplicateEl(selectedElId)}
                  title="Duplikat (⌘D)"
                  className="rounded-full p-1 hover:bg-[var(--surface-secondary)] cursor-pointer"
                >
                  <Copy className="h-3 w-3" />
                </button>
              ) : null}
              {onToggleLockEl ? (
                <button
                  type="button"
                  onClick={() => onToggleLockEl(selectedElId)}
                  title={selectedBox.locked ? 'Buka kunci' : 'Kunci layer'}
                  className="rounded-full p-1 hover:bg-[var(--surface-secondary)] cursor-pointer"
                >
                  {selectedBox.locked ? <Unlock className="h-3 w-3 text-amber-500" /> : <Lock className="h-3 w-3" />}
                </button>
              ) : null}
              {onReorderEl ? (
                <>
                  <button
                    type="button"
                    onClick={() => onReorderEl(selectedElId, 'up')}
                    title="Majukan layer"
                    className="rounded-full p-1 hover:bg-[var(--surface-secondary)] cursor-pointer"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onReorderEl(selectedElId, 'down')}
                    title="Mundurkan layer"
                    className="rounded-full p-1 hover:bg-[var(--surface-secondary)] cursor-pointer"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                </>
              ) : null}
              {onDeleteEl && !selectedBox.locked ? (
                <button
                  type="button"
                  onClick={() => onDeleteEl(selectedElId)}
                  title="Hapus layer (Del)"
                  className="rounded-full p-1 text-[var(--danger-color)] hover:bg-[var(--danger-soft)] cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Neutral AI Processing Loading Overlay (never exposes model/provider name) */}
        {loading ? (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[var(--app-background)]/75 backdrop-blur-md">
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 animate-bounce rounded-full bg-[var(--editorial-highlight)] [animation-delay:-0.2s]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-[var(--editorial-highlight)] [animation-delay:-0.1s]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-[var(--editorial-highlight)]" />
            </div>
            <p className="text-xs font-semibold text-[var(--text-primary)]">{loadingLabel}</p>
            <div className="h-1.5 w-44 overflow-hidden rounded-full bg-[var(--surface-elevated)]">
              <div className="h-full w-2/3 animate-pulse rounded-full bg-[var(--editorial-highlight)]" />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
