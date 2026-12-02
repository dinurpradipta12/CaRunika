import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SlidingPillTrack } from '@/components/common/SlidingPillTrack';
import {
  Calendar,
  Check,
  ChevronLeft,
  Crown,
  ExternalLink,
  Kanban,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  fetchAdminPlatformAnalytics,
  isAdminAuthenticated,
  type AdminPlatformAnalytics,
} from '@/services/admin/adminService';
import {
  fetchAdminMonetizationOverview,
  formatIdr,
  reviewAdminPaymentSubmission,
  type AdminMonetizationOverview,
} from '@/services/monetization/monetizationService';
import {
  listPlannedContentItems,
  syncPlannedContentItemsFromCloud,
  type PlannedContentItem,
} from '@/services/pipeline/contentPlanService';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { PipelineStage } from '@/types/pipeline';
import { cn } from '@/utils/cn';

const AdminLoginModal = lazy(() =>
  import('@/components/modals/AdminLoginModal').then((m) => ({ default: m.AdminLoginModal }))
);

type MobileRightTab = 'pipeline' | 'plan' | 'admin';

const STAGE_BADGE: Record<PipelineStage, { label: string; cls: string }> = {
  idea: { label: 'Idea', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  drafting: { label: 'Drafting', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  client_review: { label: 'Review', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  revision: { label: 'Revision', cls: 'bg-orange-50 text-orange-800 border-orange-200' },
  approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  scheduled: { label: 'Scheduled', cls: 'bg-violet-50 text-violet-800 border-violet-200' },
  published: { label: 'Published', cls: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
};

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
}

export function MobileRightWorkspaceDrawer({
  disabled = false,
}: {
  disabled?: boolean;
}) {
  const navigate = useNavigate();
  const projects = useProjectsStore((s) => s.projects);
  const loadProjects = useProjectsStore((s) => s.loadProjects);
  const activeBrandId = useBrandsStore((s) => s.activeBrandId);
  const pushToast = useToastStore((s) => s.pushToast);

  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<MobileRightTab>('pipeline');
  const [isAdmin, setIsAdmin] = useState(() => isAdminAuthenticated());
  const [adminModalOpen, setAdminModalOpen] = useState(false);

  const [plannedItems, setPlannedItems] = useState<PlannedContentItem[]>([]);
  const [loadingPlan, setLoadingPlan] = useState(false);

  const [adminOverview, setAdminOverview] = useState<AdminMonetizationOverview | null>(null);
  const [adminAnalytics, setAdminAnalytics] = useState<AdminPlatformAnalytics | null>(null);
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  // Secret 3x rapid tap on the "." period in footer
  const dotTapTimesRef = useRef<number[]>([]);

  const handleSecretDotTap = () => {
    const now = Date.now();
    const recent = dotTapTimesRef.current.filter((t) => now - t < 1500);
    recent.push(now);
    dotTapTimesRef.current = recent;
    if (recent.length >= 3) {
      dotTapTimesRef.current = [];
      if (isAdminAuthenticated()) {
        setIsAdmin(true);
        setActiveTab('admin');
      } else {
        setAdminModalOpen(true);
      }
    }
  };

  useEffect(() => {
    const syncAdmin = () => {
      const authed = isAdminAuthenticated();
      setIsAdmin(authed);
      if (!authed && activeTab === 'admin') {
        setActiveTab('pipeline');
      }
    };
    window.addEventListener('carousel:admin-updated', syncAdmin);
    return () => window.removeEventListener('carousel:admin-updated', syncAdmin);
  }, [activeTab]);

  // Allow programmatic open via custom event
  useEffect(() => {
    const onOpenDrawer = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: MobileRightTab }>).detail;
      if (detail?.tab) {
        if (detail.tab === 'admin' && !isAdminAuthenticated()) {
          setAdminModalOpen(true);
        } else {
          setActiveTab(detail.tab);
        }
      }
      setOpen(true);
    };
    window.addEventListener('cozel:open-mobile-right-drawer', onOpenDrawer);
    return () => window.removeEventListener('cozel:open-mobile-right-drawer', onOpenDrawer);
  }, []);

  // Edge swipe right-to-left (from right edge of mobile screen) to open,
  // and swipe left-to-right when open to close.
  useEffect(() => {
    if (disabled) return;
    let startX = 0;
    let startY = 0;
    let trackingOpen = false;
    let trackingClose = false;

    const onTouchStart = (e: TouchEvent) => {
      if (window.innerWidth >= 1024 || e.touches.length !== 1) return;
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      trackingOpen = !open && startX >= window.innerWidth - 48;
      trackingClose = open;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if ((!trackingOpen && !trackingClose) || e.changedTouches.length === 0) return;
      const touch = e.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const isHorizontal = Math.abs(dx) > Math.abs(dy) * 1.25;

      if (trackingOpen && isHorizontal && dx <= -44) {
        setOpen(true);
      } else if (trackingClose && isHorizontal && dx >= 56) {
        setOpen(false);
      }
      trackingOpen = false;
      trackingClose = false;
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [disabled, open]);

  const refreshPlanAndPipeline = useCallback(async () => {
    setLoadingPlan(true);
    try {
      await loadProjects();
      setPlannedItems(listPlannedContentItems(activeBrandId));
      await syncPlannedContentItemsFromCloud(activeBrandId);
      setPlannedItems(listPlannedContentItems(activeBrandId));
    } catch {
      // keep local data on offline
    } finally {
      setLoadingPlan(false);
    }
  }, [activeBrandId, loadProjects]);

  const refreshAdminData = useCallback(async () => {
    if (!isAdminAuthenticated()) return;
    setLoadingAdmin(true);
    try {
      const [overview, analytics] = await Promise.all([
        fetchAdminMonetizationOverview().catch(() => null),
        fetchAdminPlatformAnalytics().catch(() => null),
      ]);
      if (overview) setAdminOverview(overview);
      if (analytics) setAdminAnalytics(analytics);
    } finally {
      setLoadingAdmin(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refreshPlanAndPipeline();
    if (isAdmin && activeTab === 'admin') {
      void refreshAdminData();
    }
  }, [open, activeTab, isAdmin, refreshPlanAndPipeline, refreshAdminData]);

  const scopedProjects = useMemo(() => {
    const filtered = activeBrandId
      ? projects.filter((p) => !p.brandId || p.brandId === activeBrandId)
      : projects;
    return [...filtered]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 30);
  }, [projects, activeBrandId]);

  const sortedPlanItems = useMemo(() => {
    return [...plannedItems].sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
  }, [plannedItems]);

  const pendingSubmissions = useMemo(
    () => (adminOverview?.submissions || []).filter((s) => s.status === 'pending'),
    [adminOverview]
  );

  const subByUserId = useMemo(() => {
    const map = new Map<string, { tierName: string; status: string }>();
    for (const row of adminOverview?.subscriptions || []) {
      map.set(row.userId, { tierName: row.tierName, status: row.status });
    }
    return map;
  }, [adminOverview]);

  const handleQuickReview = async (submissionId: string, decision: 'approved' | 'rejected') => {
    setReviewingId(submissionId);
    try {
      await reviewAdminPaymentSubmission(
        submissionId,
        decision,
        decision === 'approved' ? 'Approved via Cozel Mobile Drawer' : 'Ditolak via Cozel Mobile Drawer'
      );
      pushToast({
        title: decision === 'approved' ? 'Paket Pro Diaktifkan!' : 'Pengajuan Ditolak',
        variant: decision === 'approved' ? 'success' : 'info',
      });
      await refreshAdminData();
    } catch (err) {
      pushToast({
        title: 'Gagal memproses pengajuan',
        description: err instanceof Error ? err.message : 'Coba lagi.',
        variant: 'error',
      });
    } finally {
      setReviewingId(null);
    }
  };

  if (disabled) return null;

  return (
    <>
      {/* Subtle right-edge swipe/tap handle (mobile only) */}
      {!open ? (
        <button
          type="button"
          aria-label="Buka Pipeline & Content Plan"
          title="Geser kiri atau ketuk untuk buka Pipeline & Content Plan"
          onClick={() => setOpen(true)}
          className="fixed right-0 top-1/2 z-30 flex -translate-y-1/2 items-center justify-center rounded-l-xl border border-r-0 border-[var(--border-color)] bg-[var(--surface-primary)]/90 py-3.5 pl-1 pr-0.5 text-[var(--text-muted)] shadow-sm backdrop-blur-sm transition hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] lg:hidden cursor-pointer"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
      ) : null}

      {/* Backdrop */}
      {open ? (
        <div
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className="cs-backdrop-in fixed inset-0 z-40 bg-black/35 lg:hidden"
        />
      ) : null}

      {/* Right Slide-Over Drawer */}
      <aside
        aria-label="Mobile Workspace Drawer"
        aria-hidden={!open}
        className={cn(
          'cs-drawer-ease fixed inset-y-0 right-0 z-50 flex w-[88vw] max-w-[360px] flex-col border-l border-[var(--border-color)] bg-[var(--surface-primary)] shadow-2xl transition-transform duration-300 lg:hidden',
          open ? 'translate-x-0' : 'translate-x-full pointer-events-none'
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-color)] px-3.5 py-3">
          <div className="flex items-center gap-2">
            <Kanban className="h-4 w-4 text-[var(--accent-color)]" />
            <span className="text-sm font-bold text-[var(--text-primary)]">Workspace</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Refresh data"
              onClick={() => {
                void refreshPlanAndPipeline();
                if (isAdmin && activeTab === 'admin') void refreshAdminData();
              }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', (loadingPlan || loadingAdmin) && 'animate-spin')}
              />
            </button>
            <button
              type="button"
              aria-label="Tutup panel kanan"
              onClick={() => setOpen(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Segmented Tabs */}
        <div className="border-b border-[var(--border-color)] px-3 py-2">
          <SlidingPillTrack
            activeKey={`${activeTab}-${isAdmin ? 'a' : 'u'}-${open ? 'o' : 'c'}`}
            className="flex items-center gap-1 rounded-xl bg-[var(--surface-secondary)] p-1 text-xs"
            pillClassName={cn(
              'rounded-lg shadow-2xs',
              activeTab === 'admin' ? 'bg-[var(--accent-color)]' : 'bg-[var(--surface-primary)]'
            )}
          >
            <button
              type="button"
              data-pill-active={activeTab === 'pipeline' ? 'true' : undefined}
              onClick={() => setActiveTab('pipeline')}
              className={cn(
                'relative z-10 flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition-colors duration-200 cursor-pointer',
                activeTab === 'pipeline' ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
              )}
            >
              <Kanban className="h-3.5 w-3.5" />
              <span>Pipeline</span>
            </button>
            <button
              type="button"
              data-pill-active={activeTab === 'plan' ? 'true' : undefined}
              onClick={() => setActiveTab('plan')}
              className={cn(
                'relative z-10 flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition-colors duration-200 cursor-pointer',
                activeTab === 'plan' ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
              )}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>Plan</span>
            </button>
            {isAdmin ? (
              <button
                type="button"
                data-pill-active={activeTab === 'admin' ? 'true' : undefined}
                onClick={() => setActiveTab('admin')}
                className={cn(
                  'relative z-10 flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 font-semibold transition-colors duration-200 cursor-pointer',
                  activeTab === 'admin' ? 'text-[var(--accent-foreground)]' : 'text-emerald-800'
                )}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Admin</span>
                {pendingSubmissions.length > 0 ? (
                  <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white">
                    {pendingSubmissions.length}
                  </span>
                ) : null}
              </button>
            ) : null}
          </SlidingPillTrack>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5">
          {activeTab === 'pipeline' ? (
            <>
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Content Pipeline ({scopedProjects.length})
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    navigate('/pipeline');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-color)] hover:underline cursor-pointer"
                >
                  <span>Buka Penuh</span>
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>

              {scopedProjects.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--border-color)] p-5 text-center text-xs text-[var(--text-muted)]">
                  Belum ada deck di Content Pipeline. Mulai buat lewat chat di HP!
                </div>
              ) : (
                scopedProjects.map((project) => {
                  const stage: PipelineStage = project.pipelineStage || 'drafting';
                  const badge = STAGE_BADGE[stage] || STAGE_BADGE.drafting;
                  return (
                    <button
                      key={project.id}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        navigate(`/decks/${project.id}`);
                      }}
                      className="w-full rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3 text-left transition hover:border-[var(--accent-color)]/50 hover:bg-[var(--surface-secondary)]/50 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="line-clamp-2 text-xs font-semibold text-[var(--text-primary)]">
                          {project.title || 'Untitled Deck'}
                        </p>
                        <span
                          className={cn(
                            'shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                            badge.cls
                          )}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
                        <span>{project.slides.length} slide</span>
                        <span>
                          {project.scheduledDate
                            ? `Jadwal: ${formatShortDate(project.scheduledDate)}`
                            : `Update: ${formatShortDate(project.updatedAt)}`}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </>
          ) : null}

          {activeTab === 'plan' ? (
            <>
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Content Plan ({sortedPlanItems.length})
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    navigate('/pipeline');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-color)] hover:underline cursor-pointer"
                >
                  <span>Kalender Penuh</span>
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>

              {sortedPlanItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--border-color)] p-5 text-center text-xs text-[var(--text-muted)]">
                  Belum ada jadwal di Content Plan. Export Phasing Timeline dari Ideation untuk mengisi kalender.
                </div>
              ) : (
                sortedPlanItems.map((item) => {
                  const badge = STAGE_BADGE[item.status] || STAGE_BADGE.idea;
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="font-mono font-semibold text-[var(--accent-color)]">
                          {formatShortDate(item.scheduledDate)}
                        </span>
                        <span
                          className={cn(
                            'rounded-full border px-2 py-0.5 font-semibold',
                            badge.cls
                          )}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] text-[var(--text-muted)]">
                        {item.pillar ? (
                          <span className="rounded-md bg-[var(--surface-secondary)] px-1.5 py-0.5 font-medium text-[var(--text-secondary)]">
                            {item.pillar}
                          </span>
                        ) : null}
                        {item.format ? (
                          <span className="rounded-md bg-[var(--surface-secondary)] px-1.5 py-0.5">
                            {item.format}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
            </>
          ) : null}

          {activeTab === 'admin' && isAdmin ? (
            <div className="space-y-3">
              {/* Open Full Admin Console */}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate('/admin');
                }}
                className="flex w-full items-center justify-between rounded-2xl bg-[var(--accent-color)] px-3.5 py-2.5 text-xs font-bold text-[var(--accent-foreground)] shadow-xs transition hover:opacity-95 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Buka Full Admin Console</span>
                </span>
                <ExternalLink className="h-3.5 w-3.5" />
              </button>

              {loadingAdmin && !adminOverview ? (
                <div className="flex items-center justify-center gap-2 py-6 text-xs text-[var(--text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memuat data admin...</span>
                </div>
              ) : (
                <>
                  {/* Pending Pro Payment Approvals */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-800">
                        <Crown className="h-3.5 w-3.5 text-amber-600" />
                        <span>Approval Pembayaran Pro ({pendingSubmissions.length})</span>
                      </span>
                    </div>

                    {pendingSubmissions.length === 0 ? (
                      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/50 px-3 py-2.5 text-[11px] text-[var(--text-muted)]">
                        Tidak ada pengajuan QRIS menunggu verifikasi.
                      </div>
                    ) : (
                      pendingSubmissions.map((sub) => {
                        const busy = reviewingId === sub.id;
                        return (
                          <div
                            key={sub.id}
                            className="rounded-2xl border border-amber-500/35 bg-amber-50/50 p-3 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                                  {sub.userEmail || sub.senderName}
                                </p>
                                <p className="text-[11px] text-[var(--text-secondary)]">
                                  {sub.tierName} •{' '}
                                  <span className="font-mono font-bold text-amber-900">
                                    {formatIdr(sub.amountIdr + (sub.uniqueCode || 0))}
                                  </span>
                                </p>
                              </div>
                              <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                Pending
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleQuickReview(sub.id, 'approved')}
                                className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>{busy ? '...' : 'Approve Pro'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleQuickReview(sub.id, 'rejected')}
                                className="inline-flex items-center justify-center rounded-xl border border-rose-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60 cursor-pointer"
                              >
                                Tolak
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Compact User Summary & List */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                        <Users className="h-3.5 w-3.5" />
                        <span>User Terdaftar ({adminAnalytics?.totals.users ?? 0})</span>
                      </span>
                    </div>

                    <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
                      {(adminAnalytics?.users || []).slice(0, 20).map((u) => {
                        const sub = subByUserId.get(u.id);
                        const isPro = sub?.status === 'active';
                        return (
                          <div
                            key={u.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-2"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-[11.5px] font-semibold text-[var(--text-primary)]">
                                {u.displayName || u.email}
                              </p>
                              <p className="truncate text-[10px] text-[var(--text-muted)]">
                                {u.email} • {u.projectsCount} deck
                              </p>
                            </div>
                            <span
                              className={cn(
                                'shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-bold',
                                isPro
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-100 text-slate-600'
                              )}
                            >
                              {isPro ? sub.tierName : 'Free'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : null}
        </div>

        {/* Footer with Stealth 3x-tap "." Admin Trigger */}
        <div className="border-t border-[var(--border-color)]/70 px-3.5 py-2.5 text-center text-[11px] text-[var(--text-muted)] select-none">
          <span>Geser ke kanan untuk menutup &bull; Cozel Mobile Workspace</span>
          <button
            type="button"
            tabIndex={-1}
            aria-label="version-dot"
            onClick={handleSecretDotTap}
            className="inline cursor-default bg-transparent p-0 text-inherit focus:outline-none"
          >
            .
          </button>
        </div>
      </aside>

      {/* Stealth Admin Login Modal */}
      {adminModalOpen ? (
        <Suspense fallback={null}>
          <AdminLoginModal
            open={adminModalOpen}
            onClose={() => setAdminModalOpen(false)}
            onSuccess={() => {
              setAdminModalOpen(false);
              setIsAdmin(true);
              setActiveTab('admin');
              window.dispatchEvent(new CustomEvent('carousel:admin-updated'));
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
