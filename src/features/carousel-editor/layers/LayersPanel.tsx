import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Group,
  Lock,
  Pencil,
  Trash2,
  Ungroup,
  Unlock,
} from 'lucide-react';
import { Button } from '@/components/common/Button';
import { useEditorStore } from '@/stores/useEditorStore';
import { cn } from '@/utils/cn';

export function LayersPanel() {
  const project = useEditorStore((s) => s.project);
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex);
  const selectedElementIds = useEditorStore((s) => s.selectedElementIds);
  const setSelectedElementIds = useEditorStore((s) => s.setSelectedElementIds);
  const toggleLockElement = useEditorStore((s) => s.toggleLockElement);
  const toggleHideElement = useEditorStore((s) => s.toggleHideElement);
  const renameElement = useEditorStore((s) => s.renameElement);
  const reorderElementLayer = useEditorStore((s) => s.reorderElementLayer);
  const groupSelectedElements = useEditorStore((s) => s.groupSelectedElements);
  const ungroupSelectedElements = useEditorStore((s) => s.ungroupSelectedElements);
  const duplicateSelectedElements = useEditorStore((s) => s.duplicateSelectedElements);
  const deleteSelectedElements = useEditorStore((s) => s.deleteSelectedElements);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const slide = project?.slides[activeSlideIndex];
  if (!slide) return null;

  const layers = [...slide.elements].sort((a, b) => b.zIndex - a.zIndex);
  const hasGroupedSelection = slide.elements.some(
    (el) => selectedElementIds.includes(el.id) && el.groupId
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          Layers ({layers.length})
        </span>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="xs"
            disabled={selectedElementIds.length < 2}
            onClick={groupSelectedElements}
            title="Group selected layers"
          >
            <Group className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="xs"
            disabled={!hasGroupedSelection}
            onClick={ungroupSelectedElements}
            title="Ungroup layers"
          >
            <Ungroup className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="xs"
            disabled={selectedElementIds.length === 0}
            onClick={duplicateSelectedElements}
            title="Duplicate selected"
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="xs"
            disabled={selectedElementIds.length === 0}
            onClick={deleteSelectedElements}
            title="Delete selected"
          >
            <Trash2 className="h-3.5 w-3.5 text-[var(--danger-color)]" />
          </Button>
        </div>
      </div>

      {layers.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border-color)] p-4 text-center text-xs text-[var(--text-muted)]">
          No elements on this slide yet. Add elements from the Elements tab.
        </p>
      ) : (
        <div className="space-y-1.5">
          {layers.map((el) => {
            const isSelected = selectedElementIds.includes(el.id);
            return (
              <div
                key={el.id}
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
                className={cn(
                  'flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs transition-colors cursor-pointer',
                  isSelected
                    ? 'border-[var(--accent-color)] bg-[var(--accent-soft)]/60'
                    : 'border-[var(--border-color)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-elevated)]',
                  el.hidden && 'opacity-55'
                )}
              >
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
                      className="w-full rounded border border-[var(--accent-color)] bg-[var(--input-background)] px-1.5 py-0.5 text-xs"
                    />
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-medium text-[var(--text-primary)]">{el.name}</span>
                      {el.groupId ? (
                        <span className="rounded bg-[var(--surface-primary)] px-1 text-[10px] text-[var(--text-muted)]">
                          grp
                        </span>
                      ) : null}
                    </div>
                  )}
                  <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    {el.type}
                  </p>
                </div>

                <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    aria-label={`Rename ${el.name}`}
                    onClick={() => {
                      setDraftName(el.name);
                      setRenamingId(el.id);
                    }}
                    className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Bring ${el.name} forward`}
                    onClick={() => reorderElementLayer(el.id, 'up')}
                    className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Send ${el.name} backward`}
                    onClick={() => reorderElementLayer(el.id, 'down')}
                    className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={el.hidden ? `Show ${el.name}` : `Hide ${el.name}`}
                    onClick={() => toggleHideElement(el.id)}
                    className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {el.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    aria-label={el.locked ? `Unlock ${el.name}` : `Lock ${el.name}`}
                    onClick={() => toggleLockElement(el.id)}
                    className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {el.locked ? <Lock className="h-3 w-3 text-[var(--warning-color)]" /> : <Unlock className="h-3 w-3" />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
