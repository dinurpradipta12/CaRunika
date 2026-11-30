import { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Paintbrush,
  Plus,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/common/Button';
import { useEditorStore } from '@/stores/useEditorStore';
import { useToastStore } from '@/stores/useToastStore';
import { cn } from '@/utils/cn';
import { generateSlideThumbnailSvg } from '@/utils/thumbnail';

export function BottomSlideStrip() {
  const project = useEditorStore((s) => s.project);
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex);
  const selectedSlideIds = useEditorStore((s) => s.selectedSlideIds);
  const clipboardSlide = useEditorStore((s) => s.clipboardSlide);
  const copiedSlideStyle = useEditorStore((s) => s.copiedSlideStyle);
  const zoom = useEditorStore((s) => s.zoom);
  const setZoom = useEditorStore((s) => s.setZoom);

  const setActiveSlideIndex = useEditorStore((s) => s.setActiveSlideIndex);
  const toggleSlideSelected = useEditorStore((s) => s.toggleSlideSelected);
  const addSlide = useEditorStore((s) => s.addSlide);
  const duplicateSlide = useEditorStore((s) => s.duplicateSlide);
  const deleteSlide = useEditorStore((s) => s.deleteSlide);
  const reorderSlides = useEditorStore((s) => s.reorderSlides);
  const copySlide = useEditorStore((s) => s.copySlide);
  const pasteSlide = useEditorStore((s) => s.pasteSlide);
  const copySlideStyle = useEditorStore((s) => s.copySlideStyle);
  const pasteSlideStyle = useEditorStore((s) => s.pasteSlideStyle);
  const pushToast = useToastStore((s) => s.pushToast);

  const [dragIndex, setDragIndex] = useState<number | null>(null);

  if (!project) return null;

  return (
    <section
      aria-label="Slide filmstrip"
      className="flex shrink-0 flex-col border-t border-[var(--border-color)] bg-[var(--surface-primary)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] px-3 py-1.5 text-xs">
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="xs"
            disabled={activeSlideIndex === 0}
            onClick={() => setActiveSlideIndex(activeSlideIndex - 1)}
            aria-label="Previous slide"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <span className="font-medium text-[var(--text-primary)]">
            Slide {activeSlideIndex + 1} of {project.slides.length}
          </span>
          <Button
            variant="ghost"
            size="xs"
            disabled={activeSlideIndex >= project.slides.length - 1}
            onClick={() => setActiveSlideIndex(activeSlideIndex + 1)}
            aria-label="Next slide"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
          {selectedSlideIds.length > 0 ? (
            <span className="ml-2 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-color)]">
              {selectedSlideIds.length} selected
            </span>
          ) : null}
          <span className="hidden md:inline text-[11px] text-[var(--text-muted)]">
            • {project.slides[activeSlideIndex]?.elements.length || 0} elemen • {project.aspectRatio}
          </span>
          <span className="hidden 2xl:inline text-[10.5px] text-[var(--text-muted)]">
            • Drag untuk geser, sudut untuk skala
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <div className="hidden xl:flex items-center gap-1.5 mr-2 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-0.5 text-[10px]">
            <input
              type="range"
              min={25}
              max={150}
              step={5}
              aria-label="Quick Zoom Slider"
              value={typeof zoom === 'number' ? Math.round(zoom * 100) : 50}
              onChange={(e) => setZoom(Number(e.target.value) / 100)}
              className="w-16 cursor-pointer"
            />
            <span className="w-8 text-center font-mono">
              {zoom === 'fit' ? 'Fit' : `${Math.round(zoom * 100)}%`}
            </span>
            <button
              type="button"
              onClick={() => setZoom('fit')}
              className="border-l border-[var(--border-color)] pl-1.5 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Fit
            </button>
          </div>
          <Button variant="ghost" size="xs" onClick={() => addSlide(activeSlideIndex)}>
            <Plus className="h-3.5 w-3.5" />
            Add Slide
          </Button>
          <Button variant="ghost" size="xs" onClick={() => duplicateSlide(activeSlideIndex)}>
            <Copy className="h-3.5 w-3.5" />
            Duplicate
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              copySlide(activeSlideIndex);
              pushToast({ title: `Copied Slide ${activeSlideIndex + 1}`, variant: 'info' });
            }}
          >
            <ClipboardCopy className="h-3.5 w-3.5" />
            Copy
          </Button>
          <Button variant="ghost" size="xs" disabled={!clipboardSlide} onClick={pasteSlide}>
            <ClipboardPaste className="h-3.5 w-3.5" />
            Paste
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              copySlideStyle(activeSlideIndex);
              pushToast({ title: 'Slide background style copied', variant: 'info' });
            }}
          >
            <Paintbrush className="h-3.5 w-3.5" />
            Copy Style
          </Button>
          <Button
            variant="ghost"
            size="xs"
            disabled={!copiedSlideStyle}
            onClick={() => {
              const targetIndices = project.slides
                .map((s, idx) => (selectedSlideIds.includes(s.id) ? idx : -1))
                .filter((i) => i >= 0);
              pasteSlideStyle(targetIndices.length > 0 ? targetIndices : [activeSlideIndex]);
            }}
          >
            Paste Style
          </Button>
          <Button
            variant="ghost"
            size="xs"
            disabled={project.slides.length <= 1}
            onClick={() => deleteSlide(activeSlideIndex)}
            title="Delete Current Slide"
          >
            <Trash2 className="h-3.5 w-3.5 text-[var(--danger-color)]" />
          </Button>
        </div>
      </div>

      <div className="cs-scroller flex items-center gap-2.5 overflow-x-auto px-3 py-2.5">
        {project.slides.map((slide, idx) => {
          const isActive = idx === activeSlideIndex;
          const isChecked = selectedSlideIds.includes(slide.id);
          const thumbUrl = generateSlideThumbnailSvg(slide, project.width, project.height);
          return (
            <div
              key={slide.id}
              draggable
              onDragStart={() => setDragIndex(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIndex !== null && dragIndex !== idx) {
                  reorderSlides(dragIndex, idx);
                }
                setDragIndex(null);
              }}
              className={cn(
                'group relative flex shrink-0 flex-col rounded-xl border p-1.5 transition-all cursor-pointer',
                isActive
                  ? 'border-[var(--accent-color)] bg-[var(--accent-soft)]/50 ring-1 ring-[var(--accent-color)]'
                  : 'border-[var(--border-color)] bg-[var(--surface-secondary)] hover:border-[var(--text-muted)]'
              )}
              onClick={() => setActiveSlideIndex(idx)}
            >
              <div className="mb-1 flex items-center justify-between gap-1 px-0.5 text-[10px] font-semibold">
                <label
                  className="flex items-center gap-1 cursor-pointer"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    aria-label={`Select slide ${idx + 1}`}
                    onChange={() => toggleSlideSelected(slide.id)}
                    className="h-3 w-3 rounded"
                  />
                  <span>{idx + 1}</span>
                </label>
                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    aria-label={`Move slide ${idx + 1} left`}
                    disabled={idx === 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      reorderSlides(idx, idx - 1);
                    }}
                    className="rounded px-0.5 hover:bg-[var(--surface-primary)] disabled:opacity-30 cursor-pointer"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    aria-label={`Move slide ${idx + 1} right`}
                    disabled={idx === project.slides.length - 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      reorderSlides(idx, idx + 1);
                    }}
                    className="rounded px-0.5 hover:bg-[var(--surface-primary)] disabled:opacity-30 cursor-pointer"
                  >
                    ›
                  </button>
                </div>
              </div>

              <img
                src={thumbUrl}
                alt={`Slide ${idx + 1}: ${slide.headline}`}
                className="h-16 w-14 rounded-md border border-[var(--border-color)] object-cover bg-white"
                draggable={false}
              />
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => addSlide(project.slides.length - 1)}
          aria-label="Add new slide"
          className="flex h-[88px] w-14 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[var(--border-color)] text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Add</span>
        </button>
      </div>
    </section>
  );
}
