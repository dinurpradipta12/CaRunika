import { useState } from 'react';
import { ChevronLeft, ChevronRight, Smartphone } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { ModalDialog } from '@/components/modals/ModalDialog';
import type { Project } from '@/types/project';
import { generateSlideThumbnailSvg } from '@/utils/thumbnail';

export function PreviewModal({
  open,
  onClose,
  project,
  initialSlideIndex = 0,
}: {
  open: boolean;
  onClose: () => void;
  project: Project;
  initialSlideIndex?: number;
}) {
  const [index, setIndex] = useState(initialSlideIndex);
  const currentSlide = project.slides[index] || project.slides[0];

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Device & Swipe Preview"
      description={`${project.title} — ${project.platform} (${project.width}×${project.height})`}
      maxWidthClass="w-full max-w-xl"
    >
      {currentSlide ? (
        <div className="flex flex-col items-center gap-4">
          <div className="w-full max-w-[360px] rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3 shadow-sm">
            <div className="mb-2 flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                <Smartphone className="h-3.5 w-3.5 text-[var(--accent-color)]" />
                {project.brandSnapshot?.name || 'Carousel Studio'}
              </span>
              <span>
                {index + 1} / {project.slides.length}
              </span>
            </div>

            <div className="relative overflow-hidden rounded-xl border border-[var(--border-color)] bg-white">
              <img
                src={generateSlideThumbnailSvg(currentSlide, project.width, project.height)}
                alt={`Preview slide ${index + 1}`}
                className="w-full h-auto block"
              />
            </div>

            <div className="mt-3 flex items-center justify-center gap-1.5">
              {project.slides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Jump to slide ${idx + 1}`}
                  onClick={() => setIndex(idx)}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    idx === index ? 'w-5 bg-[var(--accent-color)]' : 'w-2 bg-[var(--border-color)]'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              disabled={index === 0}
              onClick={() => setIndex((v) => Math.max(0, v - 1))}
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={index >= project.slides.length - 1}
              onClick={() => setIndex((v) => Math.min(project.slides.length - 1, v + 1))}
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : null}
    </ModalDialog>
  );
}
