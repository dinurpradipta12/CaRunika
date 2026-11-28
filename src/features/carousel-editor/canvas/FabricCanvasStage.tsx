import { useEffect, useRef, useState } from 'react';
import { Canvas, type FabricObject } from 'fabric';
import {
  extractElementUpdateFromFabricObject,
  renderSlideToFabricCanvas,
  type TaggedFabricObject,
} from '@/features/carousel-editor/canvas/fabricRenderer';
import { useEditorStore } from '@/stores/useEditorStore';

function readSelectedElementIds(canvas: Canvas): string[] {
  return canvas
    .getActiveObjects()
    .map((obj) => (obj as TaggedFabricObject).elementId)
    .filter((id): id is string => Boolean(id));
}

export function FabricCanvasStage({ toolMode = 'select' }: { toolMode?: 'select' | 'hand' }) {
  const project = useEditorStore((s) => s.project);
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex);
  const selectedElementIds = useEditorStore((s) => s.selectedElementIds);
  const zoom = useEditorStore((s) => s.zoom);
  const setZoom = useEditorStore((s) => s.setZoom);
  const showSafeZone = useEditorStore((s) => s.showSafeZone);
  const snapToGuides = useEditorStore((s) => s.snapToGuides);
  const setSelectedElementIds = useEditorStore((s) => s.setSelectedElementIds);
  const updateElementsBatch = useEditorStore((s) => s.updateElementsBatch);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const fabricRef = useRef<Canvas | null>(null);
  const isSyncingSelectionRef = useRef(false);
  const panStateRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  const [containerSize, setContainerSize] = useState({ width: 720, height: 640 });
  const [snapGuide, setSnapGuide] = useState<{ vertical?: number; horizontal?: number }>({});
  const [isPanning, setIsPanning] = useState(false);

  const slide = project?.slides[activeSlideIndex];
  const logicalW = project?.width || 1080;
  const logicalH = project?.height || 1350;

  // Track viewport size for Fit-to-Screen zoom — throttled so ResizeObserver
  // doesn't trigger a render on every pixel change during panel transitions.
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let rafId: ReturnType<typeof requestAnimationFrame> | null = null;
    const observer = new ResizeObserver((entries) => {
      if (rafId !== null) return; // already scheduled this frame
      rafId = requestAnimationFrame(() => {
        rafId = null;
        for (const entry of entries) {
          setContainerSize({
            width: Math.max(240, entry.contentRect.width),
            height: Math.max(240, entry.contentRect.height),
          });
        }
      });
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  const fitScale = Math.min(
    (containerSize.width - 72) / Math.max(logicalW, 1),
    (containerSize.height - 72) / Math.max(logicalH, 1)
  );
  const renderScale = zoom === 'fit' ? Math.max(0.2, Math.min(1.1, fitScale)) : zoom;
  const displayW = Math.round(logicalW * renderScale);
  const displayH = Math.round(logicalH * renderScale);

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const base = typeof zoom === 'number' ? zoom : renderScale;
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    const next = Math.min(1.5, Math.max(0.2, Math.round((base + delta) * 100) / 100));
    setZoom(next);
  };

  // Initialize Fabric Canvas cleanly (React 19 StrictMode-safe)
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    host.innerHTML = '';
    const canvasEl = document.createElement('canvas');
    host.appendChild(canvasEl);

    const canvas = new Canvas(canvasEl, {
      preserveObjectStacking: true,
      selection: true,
      controlsAboveOverlay: true,
      enableRetinaScaling: true,
    });
    canvas.getRetinaScaling = () =>
      Math.max(2, Math.min(3, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 2));
    fabricRef.current = canvas;

    const handleSelection = () => {
      if (isSyncingSelectionRef.current) return;
      const ids = readSelectedElementIds(canvas);
      setSelectedElementIds(ids);
    };

    const handleObjectMoving = (opt: { target?: FabricObject }) => {
      const target = opt.target;
      if (!target || !useEditorStore.getState().snapToGuides) {
        setSnapGuide({});
        return;
      }
      const proj = useEditorStore.getState().project;
      if (!proj) return;
      const centerX = proj.width / 2;
      const centerY = proj.height / 2;
      const boundW = (target.width || 0) * (target.scaleX || 1);
      const boundH = (target.height || 0) * (target.scaleY || 1);
      const objCenterX = (target.left || 0) + boundW / 2;
      const objCenterY = (target.top || 0) + boundH / 2;

      const guide: { vertical?: number; horizontal?: number } = {};
      if (Math.abs(objCenterX - centerX) < 12) {
        target.set('left', centerX - boundW / 2);
        guide.vertical = centerX;
      }
      if (Math.abs(objCenterY - centerY) < 12) {
        target.set('top', centerY - boundH / 2);
        guide.horizontal = centerY;
      }
      setSnapGuide(guide);
    };

    const commitObjectsToStore = (objs: FabricObject[]) => {
      setSnapGuide({});
      const state = useEditorStore.getState();
      const activeSlide = state.project?.slides[state.activeSlideIndex];
      if (!activeSlide) return;

      const updates: Array<{ id: string; patch: ReturnType<typeof extractElementUpdateFromFabricObject> }> = [];
      for (const obj of objs) {
        const tagged = obj as TaggedFabricObject;
        if (!tagged.elementId) continue;
        const existing = activeSlide.elements.find((el) => el.id === tagged.elementId);
        if (!existing) continue;
        updates.push({
          id: existing.id,
          patch: extractElementUpdateFromFabricObject(tagged, existing),
        });
      }
      if (updates.length > 0) {
        updateElementsBatch(updates, true);
      }
    };

    canvas.on('selection:created', handleSelection);
    canvas.on('selection:updated', handleSelection);
    canvas.on('selection:cleared', () => {
      if (!isSyncingSelectionRef.current) setSelectedElementIds([]);
    });
    canvas.on('object:moving', handleObjectMoving);
    canvas.on('object:modified', (e) => {
      if (!e.target) return;
      const active = canvas.getActiveObjects();
      commitObjectsToStore(active.length > 0 ? active : [e.target]);
    });
    canvas.on('text:editing:exited', (e) => {
      if (e.target) commitObjectsToStore([e.target]);
    });

    return () => {
      fabricRef.current = null;
      void canvas.dispose();
      host.innerHTML = '';
    };
  }, [setSelectedElementIds, updateElementsBatch]);

  // Render current slide & dimensions whenever slide or zoom changes
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas || !slide) return;

    let cancelled = false;
    canvas.setDimensions({ width: displayW, height: displayH });

    void renderSlideToFabricCanvas(canvas, slide, logicalW, logicalH, {
      interactive: true,
      renderScale,
      shouldAbort: () => cancelled,
    }).then(() => {
      if (cancelled) return;
      // Restore active selection cleanly
      const wanted = useEditorStore.getState().selectedElementIds;
      if (wanted.length === 1) {
        const match = canvas
          .getObjects()
          .find((obj) => (obj as TaggedFabricObject).elementId === wanted[0]);
        if (match && match.selectable) {
          isSyncingSelectionRef.current = true;
          canvas.setActiveObject(match);
          canvas.requestRenderAll();
          isSyncingSelectionRef.current = false;
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [slide, logicalW, logicalH, displayW, displayH, renderScale]);

  // Reflect external selection changes (e.g. clicking a layer in LayersPanel or Quality issue)
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const currentlySelected = readSelectedElementIds(canvas);
    const same =
      currentlySelected.length === selectedElementIds.length &&
      currentlySelected.every((id) => selectedElementIds.includes(id));
    if (same) return;

    isSyncingSelectionRef.current = true;
    if (selectedElementIds.length === 0) {
      canvas.discardActiveObject();
    } else if (selectedElementIds.length === 1) {
      const target = canvas
        .getObjects()
        .find((obj) => (obj as TaggedFabricObject).elementId === selectedElementIds[0]);
      if (target && target.selectable) {
        canvas.setActiveObject(target);
      }
    }
    canvas.requestRenderAll();
    isSyncingSelectionRef.current = false;
  }, [selectedElementIds]);

  const aspectRatio = project?.aspectRatio || '4:5';

  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    canvas.selection = toolMode === 'select';
  }, [toolMode]);

  const handlePanPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (toolMode !== 'hand' || !containerRef.current) return;
    panStateRef.current = {
      x: e.clientX,
      y: e.clientY,
      left: containerRef.current.scrollLeft,
      top: containerRef.current.scrollTop,
    };
    setIsPanning(true);
  };

  const handlePanPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning || !panStateRef.current || !containerRef.current) return;
    containerRef.current.scrollLeft = panStateRef.current.left - (e.clientX - panStateRef.current.x);
    containerRef.current.scrollTop = panStateRef.current.top - (e.clientY - panStateRef.current.y);
  };

  const handlePanPointerEnd = () => {
    panStateRef.current = null;
    setIsPanning(false);
  };

  return (
    <div
      ref={containerRef}
      onWheel={handleWheelZoom}
      onPointerDown={handlePanPointerDown}
      onPointerMove={handlePanPointerMove}
      onPointerUp={handlePanPointerEnd}
      onPointerCancel={handlePanPointerEnd}
      className={`cs-canvas-stage cs-scroller relative flex flex-1 overflow-auto p-6 ${
        toolMode === 'hand' ? (isPanning ? 'cursor-grabbing select-none' : 'cursor-grab select-none') : ''
      }`}
    >
      <div
        className="relative m-auto shrink-0 rounded-lg shadow-xl ring-1 ring-black/10 transition-[width,height] duration-150"
        style={{ width: displayW, height: displayH }}
      >
        <div
          ref={canvasHostRef}
          className={`h-full w-full overflow-hidden rounded-lg ${toolMode === 'hand' ? 'pointer-events-none' : ''}`}
        />

        {showSafeZone ? (
          <div
            aria-label={`Safe Zone Overlay (${aspectRatio})`}
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg"
          >
            {aspectRatio === '9:16' ? (
              <>
                <div className="absolute inset-x-0 top-0 flex h-[14%] items-end justify-center border-b border-dashed border-rose-500/70 bg-rose-500/12 pb-1">
                  <span className="rounded bg-rose-600/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white">
                    UI Header / Notch Area
                  </span>
                </div>
                <div className="absolute inset-x-0 bottom-0 flex h-[20%] items-start justify-center border-t border-dashed border-rose-500/70 bg-rose-500/12 pt-1.5">
                  <span className="rounded bg-rose-600/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white">
                    Caption &amp; Audio Danger Zone
                  </span>
                </div>
                <div className="absolute right-0 top-[44%] flex h-[36%] w-[15%] items-center justify-center border-l border-y border-dashed border-rose-500/70 bg-rose-500/12">
                  <span className="-rotate-90 whitespace-nowrap rounded bg-rose-600/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-white">
                    Action Icons
                  </span>
                </div>
                <div className="absolute inset-x-[6%] top-[14%] bottom-[20%] rounded border border-dashed border-emerald-600/80">
                  <span className="absolute left-1.5 top-1.5 rounded bg-emerald-700/90 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                    Safe Zone • 9:16 Reels / Story
                  </span>
                </div>
              </>
            ) : aspectRatio === '4:5' ? (
              <>
                <div className="absolute inset-x-0 top-[10%] border-t border-dashed border-sky-500/70">
                  <span className="ml-2 inline-block -translate-y-1/2 rounded bg-sky-600/90 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wide text-white">
                    1:1 Profile Grid Crop
                  </span>
                </div>
                <div className="absolute inset-x-0 bottom-[10%] border-b border-dashed border-sky-500/70" />
                <div className="absolute inset-[8%] rounded border border-dashed border-emerald-600/80">
                  <span className="absolute left-1.5 top-1.5 rounded bg-emerald-700/90 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                    Safe Zone • 4:5 Feed
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="absolute inset-y-0 left-1/2 border-l border-dashed border-sky-500/35" />
                <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-sky-500/35" />
                <div className="absolute inset-[8%] rounded border border-dashed border-emerald-600/80">
                  <span className="absolute left-1.5 top-1.5 rounded bg-emerald-700/90 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                    Safe Zone • {aspectRatio === '1:1' ? '1:1 Square' : aspectRatio}
                  </span>
                </div>
              </>
            )}
          </div>
        ) : null}

        {snapToGuides && typeof snapGuide.vertical === 'number' ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-px bg-[var(--accent-color)]"
            style={{ left: Math.round(snapGuide.vertical * renderScale) }}
          />
        ) : null}

        {snapToGuides && typeof snapGuide.horizontal === 'number' ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 h-px bg-[var(--accent-color)]"
            style={{ top: Math.round(snapGuide.horizontal * renderScale) }}
          />
        ) : null}
      </div>
    </div>
  );
}
