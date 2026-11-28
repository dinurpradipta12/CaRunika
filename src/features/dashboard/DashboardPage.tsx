import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Copy,
  FileUp,
  FolderOpen,
  Layers,
  LayoutGrid,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { BUILT_IN_TEMPLATES } from '@/constants/templates';
import { localPrefs } from '@/services/storage/localPrefs';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import { getTimeGreeting, formatRelativeDate } from '@/utils/time';

export default function DashboardPage() {
  const navigate = useNavigate();
  const displayName = useSettingsStore((s) => s.settings.displayName);
  const projects = useProjectsStore((s) => s.projects);
  const duplicateProject = useProjectsStore((s) => s.duplicateProject);
  const deleteProject = useProjectsStore((s) => s.deleteProject);
  const createFromTemplate = useProjectsStore((s) => s.createFromTemplate);
  const brands = useBrandsStore((s) => s.brands);
  const libraryItems = useLibraryStore((s) => s.items);
  const pushToast = useToastStore((s) => s.pushToast);

  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  const activeProjects = projects.filter((p) => p.status !== 'archived');
  const recentProjects = activeProjects.slice(0, 6);
  const lastId = localPrefs.getLastProjectId();
  const continueProject =
    activeProjects.find((p) => p.id === lastId) || activeProjects[0] || null;

  const greeting = `${getTimeGreeting()}, ${displayName || 'Creator'}!`;

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-6 md:p-8">
      {/* Greeting Header & Primary Actions */}
      <section className="flex flex-col justify-between gap-5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-6 md:flex-row md:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            {greeting}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Ready to turn your ideas into something worth sharing?
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {continueProject ? (
            <Button variant="outline" onClick={() => navigate(`/editor/${continueProject.id}`)}>
              Continue Editing
              <ArrowRight className="h-4 w-4" />
            </Button>
          ) : null}
          <Button onClick={() => navigate('/create')}>
            <Plus className="h-4 w-4" />
            Create New Carousel
          </Button>
        </div>
      </section>

      {/* Quick Production Workflows */}
      <section aria-label="Quick creation workflows" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => navigate('/ai')}
          className="flex items-start gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-left transition-colors hover:bg-[var(--surface-secondary)] cursor-pointer"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-color)]">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">AI Content Studio</p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">Ideas, hooks, scripts & prompt mode.</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/import')}
          className="flex items-start gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-left transition-colors hover:bg-[var(--surface-secondary)] cursor-pointer"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-color)]">
            <FileUp className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">Quick Import</p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">CSV, TXT, JSON or paste script.</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/batch')}
          className="flex items-start gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-left transition-colors hover:bg-[var(--surface-secondary)] cursor-pointer"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-color)]">
            <Layers className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">Batch Generation</p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">Build multiple carousels at once.</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/brands')}
          className="flex items-start gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-left transition-colors hover:bg-[var(--surface-secondary)] cursor-pointer"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-color)]">
            <Briefcase className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">Brand Workspace</p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{brands.length} active brand kit(s).</p>
          </div>
        </button>
      </section>

      {/* Recent Projects */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Recent Projects</h2>
          <Link to="/projects" className="text-xs font-medium text-[var(--accent-color)] hover:underline">
            View all projects →
          </Link>
        </div>

        {recentProjects.length === 0 ? (
          <EmptyState
            icon={<FolderOpen className="h-6 w-6" />}
            title="No carousel projects yet"
            description="Start from a blank canvas, pick a curated editorial template, generate a storyline with AI, or import an existing CSV/TXT/JSON script."
            action={
              <>
                <Button onClick={() => navigate('/create')}>
                  <Plus className="h-4 w-4" />
                  Create New Carousel
                </Button>
                <Button variant="outline" onClick={() => navigate('/templates')}>
                  Browse Templates
                </Button>
              </>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recentProjects.map((project) => {
              const brand =
                brands.find((b) => b.id === project.brandId) || project.brandSnapshot;
              return (
                <article
                  key={project.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] transition-shadow hover:shadow-md"
                >
                  <button
                    type="button"
                    onClick={() => navigate(`/editor/${project.id}`)}
                    className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--surface-secondary)] cursor-pointer"
                  >
                    {project.thumbnailDataUrl ? (
                      <img
                        src={project.thumbnailDataUrl}
                        alt={project.title}
                        className="h-full w-full object-contain p-3"
                      />
                    ) : null}
                  </button>

                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => navigate(`/editor/${project.id}`)}
                          className="text-left text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-color)] cursor-pointer line-clamp-1"
                        >
                          {project.title}
                        </button>
                        <Badge tone={project.status === 'ready' ? 'success' : 'neutral'}>
                          {project.status}
                        </Badge>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                        <span>{project.slides.length} slides</span>
                        <span>•</span>
                        <span>{formatRelativeDate(project.updatedAt)}</span>
                        {brand ? (
                          <>
                            <span>•</span>
                            <span className="truncate max-w-[110px] font-medium">{brand.name}</span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-[var(--border-color)] pt-3">
                      <Button size="xs" variant="secondary" onClick={() => navigate(`/editor/${project.id}`)}>
                        Open Editor
                      </Button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title="Duplicate project"
                          aria-label={`Duplicate ${project.title}`}
                          onClick={() => {
                            void duplicateProject(project.id).then(() => {
                              pushToast({ title: 'Project duplicated', variant: 'success' });
                            });
                          }}
                          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete project"
                          aria-label={`Delete ${project.title}`}
                          onClick={() => setDeleteTargetId(project.id)}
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
      </section>

      {/* Template Gallery & Content Library Quick Strip */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <LayoutGrid className="h-4 w-4 text-[var(--accent-color)]" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Template Gallery</h2>
            </div>
            <Link to="/templates" className="text-xs font-medium text-[var(--accent-color)] hover:underline">
              Explore all →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {BUILT_IN_TEMPLATES.slice(0, 3).map((tpl) => (
              <div
                key={tpl.id}
                className="flex flex-col justify-between rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3.5"
              >
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-color)]">
                    {tpl.category}
                  </span>
                  <p className="mt-1 text-xs font-semibold text-[var(--text-primary)]">{tpl.name}</p>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)] line-clamp-2">{tpl.description}</p>
                </div>
                <Button
                  size="xs"
                  variant="outline"
                  className="mt-3 w-full"
                  onClick={() => {
                    void createFromTemplate(tpl, brands[0]).then((created) => {
                      navigate(`/editor/${created.id}`);
                    });
                  }}
                >
                  Apply Template
                </Button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[var(--accent-color)]" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Content Library</h2>
            </div>
            <Link to="/library" className="text-xs font-medium text-[var(--accent-color)] hover:underline">
              Open →
            </Link>
          </div>
          <div className="space-y-2">
            {libraryItems.slice(0, 3).map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3"
              >
                <span className="text-[10px] font-semibold uppercase text-[var(--accent-color)]">
                  {item.category}
                </span>
                <p className="mt-0.5 text-xs font-medium text-[var(--text-primary)]">{item.title}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTargetId)}
        title="Delete Project?"
        description="This permanently removes the project and its local version snapshots."
        confirmLabel="Delete Project"
        destructive
        onCancel={() => setDeleteTargetId(null)}
        onConfirm={() => {
          if (deleteTargetId) {
            void deleteProject(deleteTargetId).then(() => {
              pushToast({ title: 'Project deleted', variant: 'info' });
            });
          }
          setDeleteTargetId(null);
        }}
      />
    </div>
  );
}
