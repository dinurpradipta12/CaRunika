import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Contrast,
  Copy,
  CornerDownRight,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  GripVertical,
  Image as ImageIcon,
  Lock,
  Minus,
  Plus,
  Scissors,
  Search,
  Sparkles,
  Square,
  Trash2,
  Type,
  Unlock,
  X,
} from 'lucide-react';
import { buildQuickTextElement, buildShapeElement } from '@/features/carousel-editor/elementPresets';
import { useEditorStore } from '@/stores/useEditorStore';
import type {
  AdjustmentKind,
  AdjustmentSlideElement,
  ElementFilters,
  ImageSlideElement,
  ShapeSlideElement,
  SlideElement,
} from '@/types/project';
import { cn } from '@/utils/cn';
import { createId } from '@/utils/id';

type LayerDrawerMode = 'adjustment' | 'fx' | 'add' | null;

const BLEND_MODES: ReadonlyArray<{ value: GlobalCompositeOperation; label: string }> = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'soft-light', label: 'Soft Light' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
];

const ADJUSTMENT_PRESETS: ReadonlyArray<{
  kind: AdjustmentKind;
  name: string;
  intensity: number;
  tintColor?: string;
  blendMode?: GlobalCompositeOperation;
}> = [
  {
    kind: 'brightness-contrast',
    name: 'Brightness / Contrast',
    intensity: 0.25,
    blendMode: 'soft-light',
  },
  {
    kind: 'color-tint',
    name: 'Color Tint Filter',
    intensity: 0.3,
    tintColor: '#2F5D50',
    blendMode: 'multiply',
  },
  {
    kind: 'hue-saturation',
    name: 'Desaturate / Tone',
    intensity: -0.6,
    tintColor: '#808080',
    blendMode: 'saturation',
  },
  {
    kind: 'vignette',
    name: 'Vignette',
    intensity: 0.55,
    tintColor: 'rgba(0,0,0,0.75)',
    blendMode: 'multiply',
  },
  {
    kind: 'blur-grain',
    name: 'Soft Glow',
    intensity: 0.25,
    tintColor: 'rgba(255,255,255,0.3)',
    blendMode: 'screen',
  },
];

function hasLayerEffects(el: SlideElement): boolean {
  if (el.type === 'adjustment') return true;
  if (el.shadow?.enabled) return true;
  if (el.blendMode && el.blendMode !== 'source-over') return true;
  if (el.filters) {
    const f = el.filters;
    if (
      (f.brightness && f.brightness !== 0) ||
      (f.contrast && f.contrast !== 0) ||
      (f.saturation && f.saturation !== 0) ||
      (f.blur && f.blur > 0) ||
      f.grayscale ||
      f.sepia ||
      (f.tintOpacity && f.tintOpacity > 0)
    ) {
      return true;
    }
  }
  return false;
}

function LayerThumbnail({ el }: { el: SlideElement }) {
  if (el.type === 'text' || el.type === 'heading' || el.type === 'paragraph') {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)] text-[11px] font-serif font-bold text-[var(--text-primary)]">
        <Type className="h-3 w-3" />
      </span>
    );
  }
  if (el.type === 'image' || el.type === 'logo') {
    const im = el as ImageSlideElement;
    return im.src ? (
      <img
        src={im.src}
        alt=""
        className="h-6 w-6 shrink-0 rounded-md border border-[var(--border-color)] object-cover"
      />
    ) : (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-muted)]">
        <ImageIcon className="h-3 w-3" />
      </span>
    );
  }
  if (el.type === 'adjustment') {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--accent-color)]/40 bg-[var(--accent-soft)] text-[var(--accent-color)]">
        <Contrast className="h-3.5 w-3.5" />
      </span>
    );
  }
  if (el.type === 'line' || el.type === 'divider') {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-secondary)]">
        <Minus className="h-3.5 w-3.5" />
      </span>
    );
  }
  if (el.type === 'rect' || el.type === 'circle') {
    const sh = el as ShapeSlideElement;
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)]">
        <span
          className={cn('h-3.5 w-3.5 border border-black/15', el.type === 'circle' ? 'rounded-full' : 'rounded-[3px]')}
          style={{ backgroundColor: sh.fill || '#E5E7EB' }}
        />
      </span>
    );
  }
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-secondary)]">
      <Square className="h-3 w-3" />
    </span>
  );
}

type LayerDisplayNode =
  | {
      kind: 'group';
      groupId: string;
      groupName: string;
      items: Array<{ el: SlideElement; visualIndex: number }>;
      firstVisualIndex: number;
    }
  | {
      kind: 'item';
      el: SlideElement;
      visualIndex: number;
    };

export function LayersPanel() {
  const project = useEditorStore((s) => s.project);
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex);
  const selectedElementIds = useEditorStore((s) => s.selectedElementIds);
  const setSelectedElementIds = useEditorStore((s) => s.setSelectedElementIds);
  const addElement = useEditorStore((s) => s.addElement);
  const updateElement = useEditorStore((s) => s.updateElement);
  const toggleLockElement = useEditorStore((s) => s.toggleLockElement);
  const toggleHideElement = useEditorStore((s) => s.toggleHideElement);
  const renameElement = useEditorStore((s) => s.renameElement);
  const moveElementToIndex = useEditorStore((s) => s.moveElementToIndex);
  const toggleClippingMask = useEditorStore((s) => s.toggleClippingMask);
  const groupSelectedElements = useEditorStore((s) => s.groupSelectedElements);
  const ungroupSelectedElements = useEditorStore((s) => s.ungroupSelectedElements);
  const renameGroup = useEditorStore((s) => s.renameGroup);
  const toggleHideGroup = useEditorStore((s) => s.toggleHideGroup);
  const toggleLockGroup = useEditorStore((s) => s.toggleLockGroup);
  const duplicateSelectedElements = useEditorStore((s) => s.duplicateSelectedElements);
  const deleteSelectedElements = useEditorStore((s) => s.deleteSelectedElements);

  const [query, setQuery] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [drawer, setDrawer] = useState<LayerDrawerMode>(null);

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    visualIndex: number;
    position: 'above' | 'below' | 'into-group';
    groupId?: string | null;
  } | null>(null);

  const slide = project?.slides[activeSlideIndex];

  const sortedLayers = useMemo(() => {
    if (!slide) return [];
    return [...slide.elements].sort((a, b) => b.zIndex - a.zIndex);
  }, [slide]);

  const nodes = useMemo<LayerDisplayNode[]>(() => {
    const q = query.trim().toLowerCase();
    const result: LayerDisplayNode[] = [];
    const seenGroups = new Set<string>();

    sortedLayers.forEach((el, visualIndex) => {
      if (q && !el.name.toLowerCase().includes(q) && !(el.groupName || '').toLowerCase().includes(q)) {
        return;
      }

      if (el.groupId && !q) {
        if (seenGroups.has(el.groupId)) return;
        seenGroups.add(el.groupId);
        const items = sortedLayers
          .map((item, idx) => ({ el: item, visualIndex: idx }))
          .filter(({ el: item }) => item.groupId === el.groupId);
        result.push({
          kind: 'group',
          groupId: el.groupId,
          groupName: el.groupName || 'Group',
          items,
          firstVisualIndex: visualIndex,
        });
      } else {
        result.push({ kind: 'item', el, visualIndex });
      }
    });

    return result;
  }, [sortedLayers, query]);

  if (!project || !slide) return null;

  const primarySelectedEl = slide.elements.find((el) => selectedElementIds.includes(el.id));
  const hasGroupedSelection = slide.elements.some(
    (el) => selectedElementIds.includes(el.id) && Boolean(el.groupId)
  );
  const canClipPrimary = Boolean(
    primarySelectedEl &&
      (primarySelectedEl.clipToElementId ||
        sortedLayers.findIndex((e) => e.id === primarySelectedEl.id) < sortedLayers.length - 1)
  );

  const handleAddAdjustmentLayer = (preset: (typeof ADJUSTMENT_PRESETS)[number]) => {
    const created = addElement({
      id: createId('adj'),
      type: 'adjustment',
      name: preset.name,
      adjustmentKind: preset.kind,
      intensity: preset.intensity,
      tintColor: preset.tintColor,
      blendMode: preset.blendMode,
      x: 0,
      y: 0,
      width: project.width,
      height: project.height,
      rotation: 0,
      opacity: Math.abs(preset.intensity),
      locked: false,
      hidden: false,
    });
    if (created) {
      setDrawer('adjustment');
    }
  };

  const renderLayerRow = (el: SlideElement, visualIndex: number, indented = false) => {
    const isSelected = selectedElementIds.includes(el.id);
    const isClipped = Boolean(el.clipToElementId);
    const showFx = hasLayerEffects(el);
    const opacityPct = Math.round((el.opacity ?? 1) * 100);
    const isDropAbove =
      dropTarget?.visualIndex === visualIndex && dropTarget.position === 'above';
    const isDropBelow =
      dropTarget?.visualIndex === visualIndex && dropTarget.position === 'below';

    return (
      <div
        key={el.id}
        draggable={renamingId !== el.id}
        onDragStart={(e) => {
          setDraggedId(el.id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', el.id);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!draggedId || draggedId === el.id) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const position = e.clientY - rect.top < rect.height / 2 ? 'above' : 'below';
          setDropTarget({
            visualIndex,
            position,
            groupId: el.groupId ?? null,
          });
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (!draggedId || draggedId === el.id || !dropTarget) return;
          const fromVisual = sortedLayers.findIndex((item) => item.id === draggedId);
          let targetIdx =
            dropTarget.position === 'above' ? visualIndex : visualIndex + 1;
          if (fromVisual !== -1 && fromVisual < targetIdx) {
            targetIdx -= 1;
          }
          moveElementToIndex(draggedId, targetIdx, dropTarget.groupId);
          setDraggedId(null);
          setDropTarget(null);
        }}
        onDragEnd={() => {
          setDraggedId(null);
          setDropTarget(null);
        }}
        onClick={(e) => {
          if (e.shiftKey) {
            setSelectedElementIds(
              isSelected
                ? selectedElementIds.filter((id) => id !== el.id)
                : [...selectedElementIds, el.id]
            );
          } else {
            setSelectedElementIds([el.id]);
          }
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setDraftName(el.name);
          setRenamingId(el.id);
        }}
        className={cn(
          'group relative flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 text-[11.5px] transition-colors cursor-pointer select-none',
          indented && 'ml-4',
          isSelected
            ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-[var(--accent-color)]/45'
            : 'hover:bg-[var(--surface-secondary)] text-[var(--text-primary)]',
          el.hidden && 'opacity-45',
          draggedId === el.id && 'opacity-40'
        )}
      >
        {isDropAbove ? (
          <div className="pointer-events-none absolute inset-x-1 top-0 h-0.5 rounded-full bg-[var(--accent-color)]" />
        ) : null}
        {isDropBelow ? (
          <div className="pointer-events-none absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-[var(--accent-color)]" />
        ) : null}

        <button
          type="button"
          aria-label={el.hidden ? `Show ${el.name}` : `Hide ${el.name}`}
          onClick={(e) => {
            e.stopPropagation();
            toggleHideElement(el.id);
          }}
          className="shrink-0 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          {el.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>

        {isClipped ? (
          <CornerDownRight
            className="h-3 w-3 shrink-0 text-[var(--accent-color)]"
            aria-label="Clipping mask"
          />
        ) : null}

        <LayerThumbnail el={el} />

        <div className="min-w-0 flex-1">
          {renamingId === el.id ? (
            <input
              type="text"
              autoFocus
              value={draftName}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={() => {
                renameElement(el.id, draftName);
                setRenamingId(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  renameElement(el.id, draftName);
                  setRenamingId(null);
                } else if (e.key === 'Escape') {
                  setRenamingId(null);
                }
              }}
              className="w-full rounded border border-[var(--accent-color)] bg-[var(--input-background)] px-1 py-0.5 text-[11px]"
            />
          ) : (
            <span className="block truncate font-medium leading-tight">{el.name}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 text-[10px] text-[var(--text-muted)]">
          {showFx ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedElementIds([el.id]);
                setDrawer(el.type === 'adjustment' ? 'adjustment' : 'fx');
              }}
              title="Layer Effects / Filters"
              className="rounded px-1 font-serif italic font-semibold text-[var(--accent-color)] hover:bg-[var(--surface-primary)] cursor-pointer"
            >
              fx
            </button>
          ) : null}
          {opacityPct < 100 ? <span className="tabular-nums">{opacityPct}%</span> : null}
          {el.locked ? (
            <button
              type="button"
              aria-label={`Unlock ${el.name}`}
              onClick={(e) => {
                e.stopPropagation();
                toggleLockElement(el.id);
              }}
              className="text-[var(--warning-color)] cursor-pointer"
            >
              <Lock className="h-3 w-3" />
            </button>
          ) : (
            <button
              type="button"
              aria-label={`Lock ${el.name}`}
              onClick={(e) => {
                e.stopPropagation();
                toggleLockElement(el.id);
              }}
              className="opacity-0 group-hover:opacity-100 hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Unlock className="h-3 w-3" />
            </button>
          )}
          <GripVertical className="h-3 w-3 opacity-0 group-hover:opacity-60 cursor-grab" />
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {/* Search Filter (Find layer) */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find layer..."
          className="h-8 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] pl-8 pr-7 text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-color)] focus:outline-none"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear layer search"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        ) : null}
      </div>

      {/* Hierarchical Layer Stack */}
      <div className="cs-scroller flex-1 min-h-[180px] space-y-0.5 overflow-y-auto pr-0.5">
        {nodes.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--border-color)] p-4 text-center text-[11px] text-[var(--text-muted)]">
            {query ? 'Layer tidak ditemukan.' : 'Belum ada layer di slide ini.'}
          </p>
        ) : (
          nodes.map((node) => {
            if (node.kind === 'item') {
              return renderLayerRow(node.el, node.visualIndex, false);
            }

            const isCollapsed = Boolean(collapsedGroups[node.groupId]);
            const allHidden = node.items.every(({ el }) => el.hidden);
            const anyLocked = node.items.some(({ el }) => el.locked);
            const anyFx = node.items.some(({ el }) => hasLayerEffects(el));
            const allSelected =
              node.items.length > 0 &&
              node.items.every(({ el }) => selectedElementIds.includes(el.id));
            const isDropInto =
              dropTarget?.groupId === node.groupId && dropTarget.position === 'into-group';

            return (
              <div key={node.groupId} className="space-y-0.5">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!draggedId) return;
                    setDropTarget({
                      visualIndex: node.firstVisualIndex,
                      position: 'into-group',
                      groupId: node.groupId,
                    });
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (!draggedId) return;
                    moveElementToIndex(draggedId, node.firstVisualIndex, node.groupId);
                    setDraggedId(null);
                    setDropTarget(null);
                  }}
                  onClick={() => {
                    setSelectedElementIds(node.items.map(({ el }) => el.id));
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setDraftName(node.groupName);
                    setRenamingGroupId(node.groupId);
                  }}
                  className={cn(
                    'group flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 text-[11.5px] transition-colors cursor-pointer select-none',
                    allSelected
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-[var(--accent-color)]/45'
                      : 'hover:bg-[var(--surface-secondary)] text-[var(--text-primary)]',
                    isDropInto && 'ring-2 ring-[var(--accent-color)] bg-[var(--accent-soft)]/50',
                    allHidden && 'opacity-45'
                  )}
                >
                  <button
                    type="button"
                    aria-label={allHidden ? 'Show group' : 'Hide group'}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleHideGroup(node.groupId);
                    }}
                    className="shrink-0 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {allHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>

                  <button
                    type="button"
                    aria-label={isCollapsed ? 'Expand group' : 'Collapse group'}
                    onClick={(e) => {
                      e.stopPropagation();
                      setCollapsedGroups((prev) => ({
                        ...prev,
                        [node.groupId]: !prev[node.groupId],
                      }));
                    }}
                    className="shrink-0 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-secondary)]">
                    {isCollapsed ? (
                      <Folder className="h-3.5 w-3.5" />
                    ) : (
                      <FolderOpen className="h-3.5 w-3.5" />
                    )}
                  </span>

                  <div className="min-w-0 flex-1">
                    {renamingGroupId === node.groupId ? (
                      <input
                        type="text"
                        autoFocus
                        value={draftName}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setDraftName(e.target.value)}
                        onBlur={() => {
                          renameGroup(node.groupId, draftName);
                          setRenamingGroupId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            renameGroup(node.groupId, draftName);
                            setRenamingGroupId(null);
                          } else if (e.key === 'Escape') {
                            setRenamingGroupId(null);
                          }
                        }}
                        className="w-full rounded border border-[var(--accent-color)] bg-[var(--input-background)] px-1 py-0.5 text-[11px]"
                      />
                    ) : (
                      <span className="block truncate font-semibold leading-tight">
                        {node.groupName}
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1 text-[10px] text-[var(--text-muted)]">
                    {anyFx ? (
                      <span className="font-serif italic font-semibold text-[var(--accent-color)]">
                        fx
                      </span>
                    ) : null}
                    <button
                      type="button"
                      aria-label={anyLocked ? 'Unlock group' : 'Lock group'}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleLockGroup(node.groupId);
                      }}
                      className={cn(
                        'cursor-pointer',
                        anyLocked
                          ? 'text-[var(--warning-color)]'
                          : 'opacity-0 group-hover:opacity-100 hover:text-[var(--text-primary)]'
                      )}
                    >
                      {anyLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    </button>
                  </div>
                </div>

                {!isCollapsed
                  ? node.items.map(({ el, visualIndex }) => renderLayerRow(el, visualIndex, true))
                  : null}
              </div>
            );
          })
        )}
      </div>

      {/* Contextual Adjustment / Filter / Effects Drawer */}
      {drawer === 'add' ? (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/70 p-2 space-y-1.5">
          <div className="flex items-center justify-between text-[10.5px] font-semibold text-[var(--text-primary)]">
            <span>Tambah Layer Cepat</span>
            <button type="button" onClick={() => setDrawer(null)} className="cursor-pointer">
              <X className="h-3 w-3" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => {
                addElement(buildQuickTextElement(project, project.brandSnapshot));
                setDrawer(null);
              }}
              className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1.5 text-[11px] font-medium hover:border-[var(--accent-color)] cursor-pointer"
            >
              + Teks
            </button>
            <button
              type="button"
              onClick={() => {
                addElement(
                  buildShapeElement(project, 'rounded-rect', {
                    fill: project.brandSnapshot?.accentColor || '#2F5D50',
                    radius: 16,
                  })
                );
                setDrawer(null);
              }}
              className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1.5 text-[11px] font-medium hover:border-[var(--accent-color)] cursor-pointer"
            >
              + Shape Kotak
            </button>
          </div>
        </div>
      ) : null}

      {drawer === 'adjustment' ? (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/70 p-2.5 space-y-2 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--text-primary)]">
              Filter &amp; Adjustment Layer
            </span>
            <button type="button" onClick={() => setDrawer(null)} className="cursor-pointer">
              <X className="h-3 w-3" />
            </button>
          </div>

          {primarySelectedEl?.type === 'adjustment' ? (
            <div className="space-y-2 border-b border-[var(--border-color)] pb-2">
              <div className="flex items-center justify-between text-[10.5px]">
                <span className="font-medium">{primarySelectedEl.name}</span>
                <span>{Math.round((primarySelectedEl as AdjustmentSlideElement).intensity * 100)}%</span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={(primarySelectedEl as AdjustmentSlideElement).intensity}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  updateElement(primarySelectedEl.id, {
                    intensity: val,
                    opacity: Math.max(0.08, Math.abs(val)),
                  } as Partial<AdjustmentSlideElement>);
                }}
                className="w-full"
              />
              {(primarySelectedEl as AdjustmentSlideElement).adjustmentKind === 'color-tint' ? (
                <label className="flex items-center justify-between text-[10.5px]">
                  <span>Warna Tint</span>
                  <input
                    type="color"
                    value={(primarySelectedEl as AdjustmentSlideElement).tintColor || '#2F5D50'}
                    onChange={(e) =>
                      updateElement(primarySelectedEl.id, {
                        tintColor: e.target.value,
                      } as Partial<AdjustmentSlideElement>)
                    }
                    className="h-6 w-10 cursor-pointer rounded border border-[var(--border-color)]"
                  />
                </label>
              ) : null}
            </div>
          ) : null}

          {primarySelectedEl &&
          (primarySelectedEl.type === 'image' || primarySelectedEl.type === 'logo') ? (
            <div className="space-y-1.5 border-b border-[var(--border-color)] pb-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Image Adjustments ({primarySelectedEl.name})
              </p>
              {(
                [
                  ['brightness', 'Brightness', -0.6, 0.6],
                  ['contrast', 'Contrast', -0.6, 0.6],
                  ['saturation', 'Saturation', -1, 1],
                  ['blur', 'Blur', 0, 0.5],
                ] as const
              ).map(([key, label, min, max]) => {
                const current = primarySelectedEl.filters?.[key] ?? 0;
                return (
                  <div key={key} className="space-y-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span>{label}</span>
                      <span>{Math.round(current * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={0.05}
                      value={current}
                      onChange={(e) => {
                        const nextFilters: ElementFilters = {
                          ...(primarySelectedEl.filters || {}),
                          [key]: Number(e.target.value),
                        };
                        updateElement(primarySelectedEl.id, { filters: nextFilters });
                      }}
                      className="w-full"
                    />
                  </div>
                );
              })}
              <div className="flex gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    updateElement(primarySelectedEl.id, {
                      filters: {
                        ...(primarySelectedEl.filters || {}),
                        grayscale: !primarySelectedEl.filters?.grayscale,
                      },
                    })
                  }
                  className={cn(
                    'flex-1 rounded-md border py-1 text-[10px] font-medium cursor-pointer',
                    primarySelectedEl.filters?.grayscale
                      ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] text-[var(--accent-color)]'
                      : 'border-[var(--border-color)] bg-[var(--surface-primary)]'
                  )}
                >
                  B&amp;W
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateElement(primarySelectedEl.id, {
                      filters: {
                        ...(primarySelectedEl.filters || {}),
                        sepia: !primarySelectedEl.filters?.sepia,
                      },
                    })
                  }
                  className={cn(
                    'flex-1 rounded-md border py-1 text-[10px] font-medium cursor-pointer',
                    primarySelectedEl.filters?.sepia
                      ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] text-[var(--accent-color)]'
                      : 'border-[var(--border-color)] bg-[var(--surface-primary)]'
                  )}
                >
                  Sepia
                </button>
              </div>
            </div>
          ) : null}

          <div className="space-y-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Tambah Adjustment Layer Baru
            </p>
            <div className="grid grid-cols-1 gap-1">
              {ADJUSTMENT_PRESETS.map((preset) => (
                <button
                  key={preset.kind}
                  type="button"
                  onClick={() => handleAddAdjustmentLayer(preset)}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1 text-left text-[10.5px] font-medium hover:border-[var(--accent-color)] cursor-pointer"
                >
                  <span>{preset.name}</span>
                  <Plus className="h-3 w-3 text-[var(--text-muted)]" />
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {drawer === 'fx' && primarySelectedEl ? (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/70 p-2.5 space-y-2 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="truncate font-semibold text-[var(--text-primary)]">
              fx • {primarySelectedEl.name}
            </span>
            <button type="button" onClick={() => setDrawer(null)} className="cursor-pointer">
              <X className="h-3 w-3" />
            </button>
          </div>

          <label className="block space-y-1">
            <span className="text-[10px] font-medium text-[var(--text-muted)]">Blend Mode</span>
            <select
              value={primarySelectedEl.blendMode || 'source-over'}
              onChange={(e) =>
                updateElement(primarySelectedEl.id, {
                  blendMode: e.target.value as GlobalCompositeOperation,
                })
              }
              className="h-7 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 text-[11px]"
            >
              {BLEND_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-0.5">
            <div className="flex justify-between text-[10px]">
              <span>Opacity</span>
              <span>{Math.round((primarySelectedEl.opacity ?? 1) * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={primarySelectedEl.opacity ?? 1}
              onChange={(e) =>
                updateElement(primarySelectedEl.id, { opacity: Number(e.target.value) })
              }
              className="w-full"
            />
          </div>

          <div className="space-y-1 border-t border-[var(--border-color)] pt-1.5">
            <label className="flex items-center justify-between text-[10.5px] font-medium cursor-pointer">
              <span>Drop Shadow</span>
              <input
                type="checkbox"
                checked={Boolean(primarySelectedEl.shadow?.enabled)}
                onChange={(e) =>
                  updateElement(primarySelectedEl.id, {
                    shadow: {
                      enabled: e.target.checked,
                      color: primarySelectedEl.shadow?.color || 'rgba(15, 23, 42, 0.28)',
                      blur: primarySelectedEl.shadow?.blur ?? 14,
                      offsetX: primarySelectedEl.shadow?.offsetX ?? 0,
                      offsetY: primarySelectedEl.shadow?.offsetY ?? 6,
                    },
                  })
                }
              />
            </label>
            {primarySelectedEl.shadow?.enabled ? (
              <input
                type="range"
                min={2}
                max={48}
                step={2}
                value={primarySelectedEl.shadow.blur}
                onChange={(e) =>
                  updateElement(primarySelectedEl.id, {
                    shadow: {
                      ...primarySelectedEl.shadow!,
                      blur: Number(e.target.value),
                    },
                  })
                }
                className="w-full"
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Photoshop-style Bottom Action Bar */}
      <div className="flex items-center justify-between border-t border-[var(--border-color)] pt-2">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setDrawer((d) => (d === 'add' ? null : 'add'))}
            title="Tambah Layer"
            aria-label="Tambah Layer"
            className={cn(
              'inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors cursor-pointer',
              drawer === 'add'
                ? 'bg-[var(--accent-soft)] text-[var(--accent-color)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={selectedElementIds.length < 2 && !hasGroupedSelection}
            onClick={() =>
              hasGroupedSelection ? ungroupSelectedElements() : groupSelectedElements()
            }
            title={hasGroupedSelection ? 'Ungroup Layer' : 'Group Layer Terpilih'}
            aria-label={hasGroupedSelection ? 'Ungroup' : 'Group'}
            className={cn(
              'inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors cursor-pointer disabled:opacity-35',
              hasGroupedSelection
                ? 'bg-[var(--accent-soft)] text-[var(--accent-color)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Folder className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={!canClipPrimary}
            onClick={() => primarySelectedEl && toggleClippingMask(primarySelectedEl.id)}
            title="Clipping Mask ke Layer di Bawahnya"
            aria-label="Toggle Clipping Mask"
            className={cn(
              'inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors cursor-pointer disabled:opacity-35',
              primarySelectedEl?.clipToElementId
                ? 'bg-[var(--accent-soft)] text-[var(--accent-color)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Scissors className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setDrawer((d) => (d === 'adjustment' ? null : 'adjustment'))}
            title="Filter & Adjustment Layer"
            aria-label="Adjustment Layer"
            className={cn(
              'inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors cursor-pointer',
              drawer === 'adjustment'
                ? 'bg-[var(--accent-soft)] text-[var(--accent-color)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Contrast className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={!primarySelectedEl}
            onClick={() => setDrawer((d) => (d === 'fx' ? null : 'fx'))}
            title="Layer Effects & Blend Mode (fx)"
            aria-label="Layer Effects"
            className={cn(
              'inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors cursor-pointer disabled:opacity-35',
              drawer === 'fx'
                ? 'bg-[var(--accent-soft)] text-[var(--accent-color)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Sparkles className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={selectedElementIds.length === 0}
            onClick={duplicateSelectedElements}
            title="Duplikat Layer"
            aria-label="Duplicate selected"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-35"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={selectedElementIds.length === 0}
            onClick={deleteSelectedElements}
            title="Hapus Layer"
            aria-label="Delete selected"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--danger-color)] hover:bg-[var(--danger-soft)] cursor-pointer disabled:opacity-35"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
