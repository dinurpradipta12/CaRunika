import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, EyeOff, ShieldCheck, Wrench } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ModalDialog } from '@/components/modals/ModalDialog';
import { runQualityCheck, type QualityIssue } from '@/features/quality-checker/qualityEngine';
import { useEditorStore } from '@/stores/useEditorStore';
import { useToastStore } from '@/stores/useToastStore';
import type { TextSlideElement } from '@/types/project';
import { pickReadableTextColor } from '@/utils/color';

export function QualityCheckerDrawer({
  open,
  onClose,
  onOpenExport,
}: {
  open: boolean;
  onClose: () => void;
  onOpenExport: () => void;
}) {
  const project = useEditorStore((s) => s.project);
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex);
  const setActiveSlideIndex = useEditorStore((s) => s.setActiveSlideIndex);
  const setSelectedElementIds = useEditorStore((s) => s.setSelectedElementIds);
  const updateElement = useEditorStore((s) => s.updateElement);
  const applyLayoutToSlides = useEditorStore((s) => s.applyLayoutToSlides);
  const pushToast = useToastStore((s) => s.pushToast);

  const [scope, setScope] = useState<'all' | 'current'>('all');
  const [ignoredIds, setIgnoredIds] = useState<Set<string>>(new Set());

  const report = useMemo(() => {
    if (!project) return null;
    return runQualityCheck(project, scope === 'current' ? activeSlideIndex : undefined);
  }, [project, scope, activeSlideIndex]);

  if (!project || !report) return null;

  const visibleIssues = report.issues.filter((i) => !ignoredIds.has(i.id));

  const handleJumpToIssue = (issue: QualityIssue) => {
    setActiveSlideIndex(issue.slideIndex);
    if (issue.elementId) {
      setTimeout(() => {
        setSelectedElementIds([issue.elementId!]);
      }, 60);
    }
  };

  const handleApplyFix = (issue: QualityIssue) => {
    const slide = project.slides[issue.slideIndex];
    if (!slide) return;
    setActiveSlideIndex(issue.slideIndex);

    if (issue.fixType === 'increase-font-size' && issue.elementId) {
      updateElement(issue.elementId, { fontSize: 26 });
      pushToast({ title: 'Updated font size to 26px', variant: 'success' });
      return;
    }

    if (issue.fixType === 'improve-contrast' && issue.elementId) {
      const el = slide.elements.find((e) => e.id === issue.elementId) as TextSlideElement | undefined;
      if (el) {
        const bg = el.backgroundColor || slide.background || '#FFFFFF';
        updateElement(el.id, { color: pickReadableTextColor(bg, '#111827', '#FFFFFF') });
        pushToast({ title: 'Adjusted text color for readability', variant: 'success' });
      }
      return;
    }

    if (issue.fixType === 'bring-into-bounds' && issue.elementId) {
      const el = slide.elements.find((e) => e.id === issue.elementId);
      if (el) {
        const clampedX = Math.max(40, Math.min(project.width - el.width - 40, el.x));
        const clampedY = Math.max(40, Math.min(project.height - el.height - 40, el.y));
        updateElement(el.id, { x: clampedX, y: clampedY });
        pushToast({ title: 'Moved element inside canvas bounds', variant: 'success' });
      }
      return;
    }

    if (issue.fixType === 'add-cta-slide') {
      applyLayoutToSlides('cta-closing', 'current');
      pushToast({ title: 'Applied CTA / Closing layout to final slide', variant: 'success' });
    }
  };

  const badgeTone =
    visibleIssues.some((i) => i.severity === 'Critical Issue')
      ? 'danger'
      : visibleIssues.length > 0
        ? 'warning'
        : 'success';

  const statusText =
    visibleIssues.some((i) => i.severity === 'Critical Issue')
      ? 'Critical Issue'
      : visibleIssues.length > 0
        ? 'Needs Attention'
        : 'Good';

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Carousel Quality Checker"
      description="Pre-export audit for copy density, layout readability, contrast, and storyline flow."
      maxWidthClass="w-full max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button
            onClick={() => {
              onClose();
              onOpenExport();
            }}
          >
            Continue to Export
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3.5">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-5 w-5 text-[var(--accent-color)]" />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  Quality Score: {report.score}/100
                </span>
                <Badge tone={badgeTone}>{statusText}</Badge>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Audited {report.checkedSlides} slide(s) • {visibleIssues.length} active item(s)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              size="xs"
              variant={scope === 'all' ? 'primary' : 'outline'}
              onClick={() => setScope('all')}
            >
              Check All Slides
            </Button>
            <Button
              size="xs"
              variant={scope === 'current' ? 'primary' : 'outline'}
              onClick={() => setScope('current')}
            >
              Check Current Slide
            </Button>
          </div>
        </div>

        {visibleIssues.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-color)] py-10 text-center">
            <CheckCircle2 className="mb-2 h-8 w-8 text-[var(--success-color)]" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">Looking sharp — Good to export!</p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              No quality issues detected in this check.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {visibleIssues.map((issue) => (
              <div
                key={issue.id}
                onClick={() => handleJumpToIssue(issue)}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3.5 transition-colors hover:bg-[var(--surface-secondary)] cursor-pointer space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        issue.severity === 'Critical Issue'
                          ? 'text-[var(--danger-color)]'
                          : 'text-[var(--warning-color)]'
                      }`}
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          {issue.title}
                        </span>
                        <Badge tone={issue.severity === 'Critical Issue' ? 'danger' : 'warning'}>
                          {issue.severity}
                        </Badge>
                        <Badge tone="neutral">{issue.category}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">{issue.description}</p>
                      <p className="mt-1 text-xs text-[var(--accent-color)]">
                        Suggestion: {issue.suggestion}
                      </p>
                    </div>
                  </div>
                </div>

                <div
                  className="flex flex-wrap items-center justify-end gap-2 pt-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() =>
                      setIgnoredIds((prev) => {
                        const next = new Set(prev);
                        next.add(issue.id);
                        return next;
                      })
                    }
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                    Ignore Warning
                  </Button>
                  {issue.fixType ? (
                    <Button size="xs" variant="secondary" onClick={() => handleApplyFix(issue)}>
                      <Wrench className="h-3.5 w-3.5" />
                      Fix Suggestion
                    </Button>
                  ) : (
                    <Button size="xs" variant="outline" onClick={() => handleJumpToIssue(issue)}>
                      Go to Slide {issue.slideIndex + 1}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
