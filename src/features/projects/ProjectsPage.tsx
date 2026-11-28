import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  Copy,
  FolderOpen,
  History,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { ModalDialog } from '@/components/modals/ModalDialog';
import { VersionHistoryModal } from '@/features/carousel-editor/VersionHistoryModal';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { Project, ProjectStatus } from '@/types/project';
import { formatRelativeDate } from '@/utils/time';

export default function ProjectsPage() {
  const navigate = useNavigate();
  const projects = useProjectsStore((s) => s.projects);
  const renameProject = useProjectsStore((s) => s.renameProject);
  const duplicateProject = useProjectsStore((s) => s.duplicateProject);
  const archiveProject = useProjectsStore((s) => s.archiveProject);
  const restoreProject = useProjectsStore((s) => s.restoreProject);
  const deleteProject = useProjectsStore((s) => s.deleteProject);
  const brands = useBrandsStore((s) => s.brands);
  const pushToast = useToastStore((s) => s.pushToast);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | ProjectStatus>('active');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'created' | 'title' | 'slides'>('updated');

  const [renameTarget, setRenameTarget] = useState<Project | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Project | null>(null);

  const filtered = useMemo(() => {
    return projects
      .filter((p) => {
        if (statusFilter === 'active') return p.status !== 'archived';
        return p.status === statusFilter;
      })
      .filter((p) => (brandFilter === 'all' ? true : p.brandId === brandFilter))
      .filter((p) =>
        search.trim() ? p.title.toLowerCase().includes(search.toLowerCase()) : true
      )
      .sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'slides') return b.slides.length - a.slides.length;
        if (sortBy === 'created') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [projects, statusFilter, brandFilter, search, sortBy]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)]">Projects</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Manage carousels, restore archived work, inspect version snapshots, or duplicate decks.
          </p>
        </div>
        <Button onClick={() => navigate('/create')}>
          <Plus className="h-4 w-4" />
          New Carousel
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects..."
            className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)]"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'active' | ProjectStatus)}
          className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm text-[var(--text-primary)]"
        >
          <option value="active">All Active</option>
          <option value="draft">Draft</option>
          <option value="in-progress">In Progress</option>
          <option value="ready">Ready</option>
          <option value="archived">Archived</option>
        </select>

        <select
          aria-label="Filter by brand"
          value={brandFilter}
          onChange={(e) => setBrandFilter(e.target.value)}
          className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm text-[var(--text-primary)]"
        >
          <option value="all">All Brands</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Sort projects"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm text-[var(--text-primary)]"
        >
          <option value="updated">Sort: Recently Modified</option>
          <option value="created">Sort: Created Date</option>
          <option value="title">Sort: Title (A–Z)</option>
          <option value="slides">Sort: Most Slides</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="h-6 w-6" />}
          title="No matching projects"
          description="Try clearing search filters or create a new carousel project."
          action={<Button onClick={() => navigate('/create')}>Create New Carousel</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((project) => {
            const brand = brands.find((b) => b.id === project.brandId) || project.brandSnapshot;
            return (
              <article
                key={project.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)]"
              >
                <button
                  type="button"
                  onClick={() => navigate(`/editor/${project.id}`)}
                  className="aspect-[4/3] w-full overflow-hidden bg-[var(--surface-secondary)] cursor-pointer"
                >
                  {project.thumbnailDataUrl ? (
                    <img
                      src={project.thumbnailDataUrl}
                      alt={project.title}
                      className="h-full w-full object-contain p-3"
                    />
                  ) : null}
                </button>

                <div className="flex flex-1 flex-col justify-between p-4 space-y-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-sm font-semibold text-[var(--text-primary)] line-clamp-1">
                        {project.title}
                      </h2>
                      <Badge tone={project.status === 'archived' ? 'warning' : 'neutral'}>
                        {project.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      {project.slides.length} slides • {project.width}×{project.height} • {formatRelativeDate(project.updatedAt)}
                    </p>
                    {brand ? (
                      <p className="mt-0.5 text-[11px] font-medium text-[var(--accent-color)]">
                        Brand: {brand.name}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border-color)] pt-3">
                    <Button size="xs" onClick={() => navigate(`/editor/${project.id}`)}>
                      Edit
                    </Button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Rename"
                        aria-label={`Rename ${project.title}`}
                        onClick={() => {
                          setRenameTarget(project);
                          setRenameDraft(project.title);
                        }}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Duplicate"
                        aria-label={`Duplicate ${project.title}`}
                        onClick={() => {
                          void duplicateProject(project.id).then(() =>
                            pushToast({ title: 'Project duplicated', variant: 'success' })
                          );
                        }}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Version History"
                        aria-label={`Version history for ${project.title}`}
                        onClick={() => setHistoryTarget(project)}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <History className="h-3.5 w-3.5" />
                      </button>
                      {project.status === 'archived' ? (
                        <button
                          type="button"
                          title="Restore project"
                          aria-label={`Restore ${project.title}`}
                          onClick={() => void restoreProject(project.id)}
                          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--success-color)] cursor-pointer"
                        >
                          <ArchiveRestore className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          title="Archive project"
                          aria-label={`Archive ${project.title}`}
                          onClick={() => void archiveProject(project.id)}
                          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--warning-color)] cursor-pointer"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Delete"
                        aria-label={`Delete ${project.title}`}
                        onClick={() => setDeleteTarget(project)}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--danger-color)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ModalDialog
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Rename Project"
        maxWidthClass="w-full max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenameTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (renameTarget) {
                  void renameProject(renameTarget.id, renameDraft);
                }
                setRenameTarget(null);
              }}
            >
              Save Name
            </Button>
          </>
        }
      >
        <input
          type="text"
          autoFocus
          value={renameDraft}
          onChange={(e) => setRenameDraft(e.target.value)}
          className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm text-[var(--text-primary)]"
        />
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.title}"?`}
        description="This permanently deletes the project from local storage."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            void deleteProject(deleteTarget.id).then(() =>
              pushToast({ title: 'Project deleted', variant: 'info' })
            );
          }
          setDeleteTarget(null);
        }}
      />

      {historyTarget ? (
        <VersionHistoryModal
          open={Boolean(historyTarget)}
          onClose={() => setHistoryTarget(null)}
          project={historyTarget}
          onRestored={(restored) => navigate(`/editor/${restored.id}`)}
        />
      ) : null}
    </div>
  );
}
