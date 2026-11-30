import { useEffect, useRef, useState } from 'react';
import { ActiveSelection, Canvas, Point, util, type FabricObject } from 'fabric';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Group,
  Lock,
  Trash2,
  Ungroup,
  Unlock,
} from 'lucide-react';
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

function expandGroupElementIds(
  slide: { elements: Array<{ id: string; groupId?: string; hidden?: boolean }> } | undefined,
  rawIds: string[]
): string[] {
  if (!slide || rawIds.length === 0) return rawIds;
  const groupIds = new Set<string>();
  for (const id of rawIds) {
    const el = slide.elements.find((item) => item.id === id);
    if (el?.groupId) groupIds.add(el.groupId);
  }
  if (groupIds.size === 0) return rawIds;
  const expanded = new Set(rawIds);
  for (const el of slide.elements) {
    if (el.groupId && groupIds.has(el.groupId) && !el.hidden) {
      expanded.add(el.id);
    }
  }
  return Array.from(expanded);
}

function applySelectionToCanvas(canvas: Canvas, wantedIds: string[]): void {
  const currentIds = readSelectedElementIds(canvas);
  const same =
    currentIds.length === wantedIds.length &&
    wantedIds.every((id) => currentIds.includes(id));
  if (same) return;

  canvas.discardActiveObject();

  if (wantedIds.length === 0) {
    canvas.requestRenderAll();
    return;
  }
  const targets = canvas.getObjects().filter((obj) => {
    const id = (obj as TaggedFabricObject).elementId;
    return Boolean(id && wantedIds.includes(id) && obj.selectable && !obj.group);
  });
  if (targets.length === 1) {
    canvas.setActiveObject(targets[0]);
  } else if (targets.length > 1) {
    const activeSel = new ActiveSelection(targets, { canvas });
    canvas.setActiveObject(activeSel);
  }
  canvas.requestRenderAll();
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
  const duplicateSelectedElements = useEditorStore((s) => s.duplicateSelectedElements);
  const reorderElementLayer = useEditorStore((s) => s.reorderElementLayer);
  const toggleLockElement = useEditorStore((s) => s.toggleLockElement);
  const deleteSelectedElements = useEditorStore((s) => s.deleteSelectedElements);
  const groupSelectedElements = useEditorStore((s) => s.groupSelectedElements);
  const ungroupSelectedElements = useEditorStore((s) => s.ungroupSelectedElements);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const artboardRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const fabricRef = useRef<Canvas | null>(null);
  const isSyncingSelectionRef = useRef(false);
  const isRenderingCanvasRef = useRef(false);
  const panStateRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const animatedScaleRef = useRef<number | null>(null);
  const renderedCanvasScaleRef = useRef<number | null>(null);
  const zoomRafRef = useRef<number | null>(null);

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
    const zoomFactor = Math.exp(-e.deltaY * 0.0022);
    const next = Math.min(2.0, Math.max(0.2, Math.round(base * zoomFactor * 1000) / 1000));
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
      const rawIds = readSelectedElementIds(canvas);
      const state = useEditorStore.getState();
      const activeSlide = state.project?.slides[state.activeSlideIndex];
      const expandedIds = expandGroupElementIds(activeSlide, rawIds);
      setSelectedElementIds(expandedIds);

      if (expandedIds.length > rawIds.length) {
        queueMicrotask(() => {
          if (fabricRef.current !== canvas) return;
          isSyncingSelectionRef.current = true;
          try {
            applySelectionToCanvas(canvas, expandedIds);
          } finally {
            isSyncingSelectionRef.current = false;
          }
        });
      }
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

    const commitObjectsToStore = (objs: FabricObject[], fromActiveSelection = false) => {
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

        let targetForExtract: TaggedFabricObject = tagged;
        if (fromActiveSelection && obj.group) {
          const matrix = obj.calcTransformMatrix();
          const decomposed = util.qrDecompose(matrix);
          const halfW = (obj.width || 0) / 2;
          const halfH = (obj.height || 0) / 2;
          const topLeft = util.transformPoint(new Point(-halfW, -halfH), matrix);
          targetForExtract = Object.assign(Object.create(Object.getPrototypeOf(obj)), obj, {
            left: topLeft.x,
            top: topLeft.y,
            angle: decomposed.angle,
            scaleX: decomposed.scaleX,
            scaleY: decomposed.scaleY,
          }) as TaggedFabricObject;
        }

        updates.push({
          id: existing.id,
          patch: extractElementUpdateFromFabricObject(targetForExtract, existing),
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
      const activeObj = canvas.getActiveObject();
      if (activeObj instanceof ActiveSelection) {
        commitObjectsToStore(activeObj.getObjects(), true);
      } else {
        const active = canvas.getActiveObjects();
        commitObjectsToStore(active.length > 0 ? active : [e.target]);
      }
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

  // Render current slide contents when slide or logical dimensions change
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas || !slide) return;

    let cancelled = false;
    isRenderingCanvasRef.current = true;
    const initialScale = animatedScaleRef.current ?? renderScale;
    animatedScaleRef.current = initialScale;
    renderedCanvasScaleRef.current = initialScale;
    if (canvasHostRef.current) {
      canvasHostRef.current.style.transform = '';
      canvasHostRef.current.style.width = `${Math.round(logicalW * initialScale)}px`;
      canvasHostRef.current.style.height = `${Math.round(logicalH * initialScale)}px`;
    }
    canvas.setDimensions({
      width: Math.round(logicalW * initialScale),
      height: Math.round(logicalH * initialScale),
    });

    void renderSlideToFabricCanvas(canvas, slide, logicalW, logicalH, {
      interactive: true,
      renderScale: initialScale,
      shouldAbort: () => cancelled,
    }).then(() => {
      if (cancelled) return;
      isRenderingCanvasRef.current = false;
      // Restore active selection cleanly (single or multi/group ActiveSelection)
      const wanted = useEditorStore.getState().selectedElementIds;
      if (wanted.length > 0) {
        isSyncingSelectionRef.current = true;
        try {
          applySelectionToCanvas(canvas, wanted);
        } finally {
          isSyncingSelectionRef.current = false;
        }
      }
    });

    return () => {
      cancelled = true;
      isRenderingCanvasRef.current = false;
    };
  }, [slide, logicalW, logicalH]);

  // Smoothly animate zoom via GPU CSS transform during motion, then commit crisp synchronous Fabric renderAll at rest
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas) return;

    const commitCrispScale = (scale: number) => {
      const w = Math.round(logicalW * scale);
      const h = Math.round(logicalH * scale);
      renderedCanvasScaleRef.current = scale;
      if (artboardRef.current) {
        artboardRef.current.style.width = `${w}px`;
        artboardRef.current.style.height = `${h}px`;
      }
      if (canvasHostRef.current) {
        canvasHostRef.current.style.transform = '';
        canvasHostRef.current.style.width = `${w}px`;
        canvasHostRef.current.style.height = `${h}px`;
      }
      canvas.setDimensions({ width: w, height: h });
      canvas.setZoom(scale);
      canvas.renderAll();
    };

    if (animatedScaleRef.current === null || renderedCanvasScaleRef.current === null) {
      animatedScaleRef.current = renderScale;
      commitCrispScale(renderScale);
      return;
    }

    if (zoomRafRef.current !== null) {
      cancelAnimationFrame(zoomRafRef.current);
      zoomRafRef.current = null;
    }

    const previewScale = (scale: number) => {
      const w = Math.round(logicalW * scale);
      const h = Math.round(logicalH * scale);
      const baseScale = renderedCanvasScaleRef.current || scale;
      if (artboardRef.current) {
        artboardRef.current.style.width = `${w}px`;
        artboardRef.current.style.height = `${h}px`;
      }
      if (canvasHostRef.current) {
        const cssRatio = scale / baseScale;
        canvasHostRef.current.style.transformOrigin = 'top left';
        canvasHostRef.current.style.transform = `scale(${cssRatio})`;
      }
    };

    const step = () => {
      const current = animatedScaleRef.current ?? renderScale;
      const diff = renderScale - current;
      if (Math.abs(diff) < 0.002) {
        animatedScaleRef.current = renderScale;
        commitCrispScale(renderScale);
        zoomRafRef.current = null;
        return;
      }
      const next = current + diff * 0.28;
      animatedScaleRef.current = next;
      previewScale(next);
      zoomRafRef.current = requestAnimationFrame(step);
    };

    zoomRafRef.current = requestAnimationFrame(step);
    return () => {
      if (zoomRafRef.current !== null) {
        cancelAnimationFrame(zoomRafRef.current);
        zoomRafRef.current = null;
      }
    };
  }, [renderScale, displayW, displayH, logicalW, logicalH]);

  // Reflect external selection changes (e.g. clicking a layer in LayersPanel or Quality issue)
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas || isRenderingCanvasRef.current) return;
    const currentlySelected = readSelectedElementIds(canvas);
    const same =
      currentlySelected.length === selectedElementIds.length &&
      currentlySelected.every((id) => selectedElementIds.includes(id));
    if (same) return;

    isSyncingSelectionRef.current = true;
    try {
      applySelectionToCanvas(canvas, selectedElementIds);
    } finally {
      isSyncingSelectionRef.current = false;
    }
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

  const selectedEls = slide
    ? slide.elements.filter((el) => selectedElementIds.includes(el.id) && !el.hidden)
    : [];
  const primarySelectedEl = selectedEls[0];
  const hasGroupedSelection = selectedEls.some((el) => Boolean(el.groupId));
  const distinctGroupIds = new Set(selectedEls.map((el) => el.groupId).filter(Boolean));
  const canGroupSelection =
    selectedEls.length >= 2 && !(distinctGroupIds.size === 1 && selectedEls.every((el) => Boolean(el.groupId)));

  let popupLeft = 0;
  let popupTop = 8;
  if (selectedEls.length > 0) {
    const minX = Math.min(...selectedEls.map((e) => e.x));
    const maxX = Math.max(...selectedEls.map((e) => e.x + e.width));
    const minY = Math.min(...selectedEls.map((e) => e.y));
    const maxY = Math.max(...selectedEls.map((e) => e.y + e.height));
    const centerX = ((minX + maxX) / 2) * renderScale;
    popupLeft = Math.max(88, Math.min(Math.max(88, displayW - 88), centerX));
    const preferredBottom = maxY * renderScale + 14;
    popupTop =
      preferredBottom <= displayH - 36
        ? preferredBottom
        : Math.max(8, minY * renderScale - 76);
  }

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
        ref={artboardRef}
        className="relative m-auto shrink-0 rounded-lg shadow-xl ring-1 ring-black/10"
        style={{ width: displayW, height: displayH }}
      >
        <div className="h-full w-full overflow-hidden rounded-lg">
          <div
            ref={canvasHostRef}
            className={toolMode === 'hand' ? 'pointer-events-none' : ''}
          />
        </div>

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

        {/* Floating Contextual Popup Below Selected Object(s) */}
        {selectedEls.length > 0 && primarySelectedEl && toolMode === 'select' ? (
          <div
            role="toolbar"
            aria-label="Object quick actions"
            onPointerDown={(e) => e.stopPropagation()}
            style={{ left: Math.round(popupLeft), top: Math.round(popupTop) }}
            className="absolute z-30 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)]/95 px-1 py-0.5 shadow-md backdrop-blur-xs"
          >
            {canGroupSelection ? (
              <button
                type="button"
                onClick={groupSelectedElements}
                title="Group objek terpilih"
                className="inline-flex h-6 items-center gap-1 rounded-full px-1.5 text-[10px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                <Group className="h-3 w-3" />
                <span>Group</span>
              </button>
            ) : null}
            {hasGroupedSelection ? (
              <button
                type="button"
                onClick={ungroupSelectedElements}
                title="Ungroup objek"
                className="inline-flex h-6 items-center gap-1 rounded-full px-1.5 text-[10px] font-medium text-[var(--accent-color)] hover:bg-[var(--accent-soft)] cursor-pointer"
              >
                <Ungroup className="h-3 w-3" />
                <span>Ungroup</span>
              </button>
            ) : null}
            {canGroupSelection || hasGroupedSelection ? (
              <div className="mx-0.5 h-3.5 w-px bg-[var(--border-color)]" />
            ) : null}
            <button
              type="button"
              onClick={duplicateSelectedElements}
              title="Duplikat (Cmd/Ctrl+D)"
              aria-label="Duplikat"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Copy className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => reorderElementLayer(primarySelectedEl.id, 'up')}
              title="Maju 1 Layer"
              aria-label="Maju 1 Layer"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ArrowUp className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => reorderElementLayer(primarySelectedEl.id, 'down')}
              title="Mundur 1 Layer"
              aria-label="Mundur 1 Layer"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ArrowDown className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => toggleLockElement(primarySelectedEl.id)}
              title={primarySelectedEl.locked ? 'Buka Kunci' : 'Kunci Elemen'}
              aria-label={primarySelectedEl.locked ? 'Buka Kunci' : 'Kunci Elemen'}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {primarySelectedEl.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={deleteSelectedElements}
              title="Hapus Elemen"
              aria-label="Hapus Elemen"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--danger-color)] hover:bg-[var(--danger-soft)] cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
