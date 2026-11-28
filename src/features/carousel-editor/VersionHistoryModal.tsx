import { useEffect, useState } from 'react';
import { History, Plus, RotateCcw } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { ModalDialog } from '@/components/modals/ModalDialog';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { Project, ProjectVersion } from '@/types/project';
import { formatRelativeDate } from '@/utils/time';

export function VersionHistoryModal({
  open,
  onClose,
  project,
  onRestored,
}: {
  open: boolean;
  onClose: () => void;
  project: Project;
  onRestored: (restored: Project) => void;
}) {
  const getVersions = useProjectsStore((s) => s.getVersions);
  const createVersionSnapshot = useProjectsStore((s) => s.createVersionSnapshot);
  const restoreVersion = useProjectsStore((s) => s.restoreVersion);
  const pushToast = useToastStore((s) => s.pushToast);

  const [versions, setVersions] = useState<ProjectVersion[]>([]);
  const [label, setLabel] = useState('');

  const load = async () => {
    const list = await getVersions(project.id);
    setVersions(list);
  };

  useEffect(() => {
    if (open) void load();
  }, [open, project.id]);

  const handleSnapshot = async () => {
    await createVersionSnapshot(project, label.trim() || 'Manual checkpoint');
    setLabel('');
    await load();
    pushToast({ title: 'Version checkpoint created', variant: 'success' });
  };

  const handleRestore = async (ver: ProjectVersion) => {
    const restored = await restoreVersion(ver.id);
    if (restored) {
      onRestored(restored);
      pushToast({ title: `Restored v${ver.versionNumber}: ${ver.label}`, variant: 'success' });
      onClose();
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Version History"
      description="Create named checkpoints and restore any earlier version of this project."
      maxWidthClass="w-full max-w-lg"
    >
      <div className="space-y-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Checkpoint name (optional)..."
            className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm"
          />
          <Button size="md" onClick={handleSnapshot}>
            <Plus className="h-4 w-4" />
            Save Version
          </Button>
        </div>

        <div className="space-y-2">
          {versions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-color)] p-6 text-center text-xs text-[var(--text-muted)]">
              No saved versions yet.
            </p>
          ) : (
            versions.map((ver) => (
              <div
                key={ver.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-medium text-[var(--text-primary)]">
                    <History className="h-3.5 w-3.5 text-[var(--accent-color)]" />
                    v{ver.versionNumber} — {ver.label}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {ver.projectSnapshot.slides.length} slides • {formatRelativeDate(ver.createdAt)}
                  </p>
                </div>
                <Button variant="outline" size="xs" onClick={() => void handleRestore(ver)}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore
                </Button>
              </div>
            ))
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
