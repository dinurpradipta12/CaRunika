import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { saveAs } from 'file-saver';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock,
  Cloud,
  Crown,
  Database,
  Download,
  ExternalLink,
  Images,
  Key,
  LayoutDashboard,
  Loader2,
  LogOut,
  Megaphone,
  Palette,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { SlidingPillTrack } from '@/components/common/SlidingPillTrack';
import { AdminPanel } from '@/components/settings/AdminPanel';
import { AdminDashboardCharts } from '@/features/admin/AdminDashboardCharts';
import { AdminManagedAiTab } from '@/features/admin/AdminManagedAiTab';
import { AdminProPackageTab } from '@/features/admin/AdminProPackageTab';
import { APP_THEME_PRESETS } from '@/constants/themes';
import {
  collectAdminUsageStats,
  fetchAdminPlatformAnalytics,
  loadAdminSession,
  loadEarlyAccessConfig,
  logoutAdmin,
  type AdminPlatformAnalytics,
  type AdminUsageStats,
  type EarlyAccessConfig,
} from '@/services/admin/adminService';
import { loadLocalAnnouncementConfig } from '@/services/admin/announcementService';
import { loadLocalLoginModalConfig } from '@/services/admin/loginModalConfigService';
import {
  computeProSubscriptionBadgeInfo,
  fetchAdminMonetizationOverview,
  type AdminUserSubscriptionRow,
} from '@/services/monetization/monetizationService';
import {
  getEffectiveSupabaseConfig,
  testSupabaseConnection,
  type SupabaseConnectionTestResult,
} from '@/services/supabase/client';
import type { ExportFormat } from '@/services/export/exportEngine';
import { exportWorkspaceBackupJson, importWorkspaceBackupJson } from '@/services/sync/syncEngine';
import { useAuthStore } from '@/stores/useAuthStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import { cn } from '@/utils/cn';

export type AdminConsoleTab =
  | 'dashboard'
  | 'analytics'
  | 'managed-ai'
  | 'pro-members'
  | 'pro-package'
  | 'early-access'
  | 'broadcast'
  | 'app-settings';

const ADMIN_TABS: Array<{
  id: AdminConsoleTab;
  label: string;
  description: string;
  icon: typeof LayoutDashboard;
}> = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    description: 'Ringkasan sistem & status fitur aktif',
    icon: LayoutDashboard,
  },
  {
    id: 'analytics',
    label: 'Analitik & User',
    description: 'Statistik pemakaian, token AI, dan daftar user',
    icon: BarChart3,
  },
  {
    id: 'managed-ai',
    label: 'Managed AI & Kuota',
    description: 'Token AI server-side, bobot kuota 5 jam & paket user',
    icon: ShieldCheck,
  },
  {
    id: 'pro-members',
    label: 'Member & Approval',
    description: 'Antrean approval QRIS, kelola akses member Pro & grant manual',
    icon: UserCheck,
  },
  {
    id: 'pro-package',
    label: 'Pro Package',
    description: 'Mode berbayar, QRIS, paket harga & bot notifikasi',
    icon: Crown,
  },
  {
    id: 'early-access',
    label: 'Early Access',
    description: 'Gerbang akses privat & link undangan',
    icon: Key,
  },
  {
    id: 'broadcast',
    label: 'Broadcast',
    description: 'Popup pengumuman What\'s New ke semua user',
    icon: Megaphone,
  },
  {
    id: 'app-settings',
    label: 'Pengaturan App',
    description: 'Tampilan login, tema default, & diagnostik app',
    icon: Settings2,
  },
];

function isValidAdminTab(value: string | null): value is AdminConsoleTab {
  return ADMIN_TABS.some((t) => t.id === value);
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat('id-ID').format(Math.round(n));
}

function formatDateTime(iso?: string | number | null): string {
  if (!iso) return '—';
  const date = typeof iso === 'number' ? new Date(iso) : new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

type UserSortKey = 'recent' | 'decks' | 'joined';
type UserSubscriptionFilterTab = 'all' | 'subscribed' | 'expiring-soon';

export function AdminConsolePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const pushToast = useToastStore((s) => s.pushToast);
  const loadProjects = useProjectsStore((s) => s.loadProjects);

  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const authUser = useAuthStore((s) => s.user);
  const authStatus = useAuthStore((s) => s.status);

  const rawTab = searchParams.get('tab');
  const activeTab: AdminConsoleTab = isValidAdminTab(rawTab) ? rawTab : 'dashboard';

  const setActiveTab = (next: AdminConsoleTab) => {
    setSearchParams((prev) => {
      const copy = new URLSearchParams(prev);
      copy.set('tab', next);
      return copy;
    }, { replace: true });
  };

  const session = loadAdminSession();
  const [localStats, setLocalStats] = useState<AdminUsageStats | null>(null);
  const [platformAnalytics, setPlatformAnalytics] = useState<AdminPlatformAnalytics | null>(null);
  const [userSubscriptions, setUserSubscriptions] = useState<AdminUserSubscriptionRow[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const [eaConfig, setEaConfig] = useState<EarlyAccessConfig>(() => loadEarlyAccessConfig());
  const [broadcastConfig, setBroadcastConfig] = useState(() => loadLocalAnnouncementConfig());
  const [loginShowcase, setLoginShowcase] = useState(() => loadLocalLoginModalConfig());

  const [userSearch, setUserSearch] = useState('');
  const [userSort, setUserSort] = useState<UserSortKey>('recent');
  const [userSubFilter, setUserSubFilter] = useState<UserSubscriptionFilterTab>('all');

  // App & Developer Settings controls
  const [defaultNameInput, setDefaultNameInput] = useState(settings.displayName);
  const [testingSupabase, setTestingSupabase] = useState(false);
  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseConnectionTestResult | null>(null);

  useEffect(() => {
    setDefaultNameInput(settings.displayName);
  }, [settings.displayName]);

  const refreshConsoleData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [statsRes, platformRes, monetizationRes] = await Promise.all([
        collectAdminUsageStats(),
        fetchAdminPlatformAnalytics(),
        fetchAdminMonetizationOverview().catch(() => null),
      ]);
      setLocalStats(statsRes);
      setPlatformAnalytics(platformRes);
      if (monetizationRes) {
        setUserSubscriptions(monetizationRes.subscriptions);
      }
      setEaConfig(loadEarlyAccessConfig());
      setBroadcastConfig(loadLocalAnnouncementConfig());
      setLoginShowcase(loadLocalLoginModalConfig());
    } finally {
      setLoadingData(false);
    }
  }, []);

  const subscriptionLookup = useMemo(() => {
    const byId = new Map<string, AdminUserSubscriptionRow>();
    const byEmail = new Map<string, AdminUserSubscriptionRow>();
    for (const sub of userSubscriptions) {
      byId.set(sub.userId, sub);
      if (sub.userEmail) {
        byEmail.set(sub.userEmail.trim().toLowerCase(), sub);
      }
    }
    return { byId, byEmail };
  }, [userSubscriptions]);

  useEffect(() => {
    void refreshConsoleData();

    const syncLocalSnapshots = () => {
      setEaConfig(loadEarlyAccessConfig());
      setBroadcastConfig(loadLocalAnnouncementConfig());
      setLoginShowcase(loadLocalLoginModalConfig());
    };
    window.addEventListener('carousel:early-access-updated', syncLocalSnapshots);
    window.addEventListener('carousel:announcement-updated', syncLocalSnapshots);
    window.addEventListener('carousel:login-modal-config-updated', syncLocalSnapshots);
    return () => {
      window.removeEventListener('carousel:early-access-updated', syncLocalSnapshots);
      window.removeEventListener('carousel:announcement-updated', syncLocalSnapshots);
      window.removeEventListener('carousel:login-modal-config-updated', syncLocalSnapshots);
    };
  }, [refreshConsoleData]);

  const enrichedUsers = useMemo(() => {
    const list = platformAnalytics?.users ?? [];
    const nowMs = Date.now();
    return list.map((u) => {
      const sub =
        subscriptionLookup.byId.get(u.id) ||
        subscriptionLookup.byEmail.get((u.email || '').trim().toLowerCase());
      const expiresMs = sub?.expiresAt ? new Date(sub.expiresAt).getTime() : NaN;
      const isExpired = Boolean(
        sub &&
          sub.tierId !== 'free' &&
          sub.expiresAt &&
          Number.isFinite(expiresMs) &&
          expiresMs <= nowMs
      );
      const isActivePro = Boolean(
        sub && sub.tierId !== 'free' && sub.status === 'active' && !isExpired
      );
      const proBadgeInfo = sub
        ? computeProSubscriptionBadgeInfo(
            {
              tierId: sub.tierId,
              tierName: sub.tierName,
              status: sub.status,
              startsAt: sub.startsAt,
              expiresAt: sub.expiresAt,
              updatedAt: sub.updatedAt,
            },
            isActivePro,
            nowMs
          )
        : null;
      const isExpiringSoon = Boolean(proBadgeInfo?.hasProBadge && proBadgeInfo.canRenewNow);

      return {
        user: u,
        sub,
        expiresMs,
        isExpired,
        isActivePro,
        isExpiringSoon,
        remainingLabel: proBadgeInfo?.remainingLabel || '',
      };
    });
  }, [platformAnalytics?.users, subscriptionLookup]);

  const userTabCounts = useMemo(() => {
    let subscribed = 0;
    let expiringSoon = 0;
    for (const row of enrichedUsers) {
      if (row.isActivePro) subscribed += 1;
      if (row.isExpiringSoon) expiringSoon += 1;
    }
    return {
      all: enrichedUsers.length,
      subscribed,
      expiringSoon,
    };
  }, [enrichedUsers]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    const byTab = enrichedUsers.filter((row) => {
      if (userSubFilter === 'subscribed') return row.isActivePro;
      if (userSubFilter === 'expiring-soon') return row.isExpiringSoon;
      return true;
    });

    const filtered = q
      ? byTab.filter(
          ({ user: u }) =>
            u.displayName.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            u.id.toLowerCase().includes(q)
        )
      : byTab;

    return [...filtered].sort((a, b) => {
      if (userSubFilter === 'expiring-soon') {
        const aExp = Number.isFinite(a.expiresMs) ? a.expiresMs : Number.MAX_SAFE_INTEGER;
        const bExp = Number.isFinite(b.expiresMs) ? b.expiresMs : Number.MAX_SAFE_INTEGER;
        if (aExp !== bExp) return aExp - bExp;
      }
      if (userSort === 'decks') {
        return b.user.projectsCount - a.user.projectsCount || b.user.brandsCount - a.user.brandsCount;
      }
      if (userSort === 'joined') {
        return Date.parse(b.user.createdAt || '0') - Date.parse(a.user.createdAt || '0');
      }
      const aRecent = Date.parse(a.user.lastSignInAt || a.user.lastProjectAt || a.user.createdAt || '0');
      const bRecent = Date.parse(b.user.lastSignInAt || b.user.lastProjectAt || b.user.createdAt || '0');
      return bRecent - aRecent;
    });
  }, [enrichedUsers, userSubFilter, userSearch, userSort]);

  const handleLogoutAdmin = () => {
    logoutAdmin();
    pushToast({ title: 'Keluar dari Admin Console', variant: 'info' });
    navigate('/', { replace: true });
  };

  const handleTestSupabase = async () => {
    setTestingSupabase(true);
    try {
      const res = await testSupabaseConnection();
      setSupabaseStatus(res);
      pushToast({
        title: res.ok ? 'Koneksi Supabase Sehat' : 'Koneksi Supabase Bermasalah',
        description: res.message,
        variant: res.ok ? 'success' : 'warning',
      });
    } finally {
      setTestingSupabase(false);
    }
  };

  const handleExportBackup = async () => {
    const json = await exportWorkspaceBackupJson();
    saveAs(
      new Blob([json], { type: 'application/json;charset=utf-8' }),
      `cozel-admin-backup-${new Date().toISOString().slice(0, 10)}.json`
    );
    pushToast({ title: 'Backup workspace diunduh', variant: 'success' });
  };

  const handleImportBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await importWorkspaceBackupJson(await file.text());
      await loadProjects();
      pushToast({
        title: 'Backup berhasil dipulihkan',
        description: `${res.projectsImported} deck & ${res.brandsImported} brand dipulihkan.`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal memulihkan backup',
        description: err instanceof Error ? err.message : 'Format JSON tidak valid.',
        variant: 'error',
      });
    } finally {
      e.target.value = '';
    }
  };

  const supabaseCfg = getEffectiveSupabaseConfig();
  const isCloudAnalytics = platformAnalytics?.source === 'cloud';

  return (
    <div className="w-full space-y-6 px-4 py-5 sm:px-6 lg:px-8">
      {/* Top Admin Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--editorial-highlight)]/35 bg-[var(--accent-soft)] p-5">
        <div className="flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--editorial-highlight)] text-[var(--accent-foreground)] shadow-sm">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-xl">
                Admin &amp; Developer Console
              </h1>
              <Badge tone={session?.serverVerified ? 'success' : 'warning'}>
                {session?.serverVerified ? 'Server Verified' : 'Mode Lokal'}
              </Badge>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Pusat kontrol khusus pemilik Cozel — analitik seluruh user, Early Access, Broadcast, tampilan Login, &amp; konfigurasi aplikasi.
              {session?.expiresAt ? ` • Sesi aktif hingga ${formatDateTime(session.expiresAt)}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={loadingData}
            onClick={() => void refreshConsoleData()}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loadingData && 'animate-spin')} />
            <span>Refresh Data</span>
          </Button>
          <Button size="sm" variant="outline" onClick={handleLogoutAdmin}>
            <LogOut className="h-3.5 w-3.5 text-[var(--danger-color)]" />
            <span>Keluar Admin</span>
          </Button>
        </div>
      </header>

      {/* Admin Console Tab Switcher */}
      <div
        role="tablist"
        aria-label="Menu Halaman Admin"
        className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1.5"
      >
        {ADMIN_TABS.map((tabItem) => {
          const Icon = tabItem.icon;
          const selected = activeTab === tabItem.id;
          return (
            <button
              key={tabItem.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tabItem.id)}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cs-focus cursor-pointer',
                selected
                  ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tabItem.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: DASHBOARD */}
      {activeTab === 'dashboard' ? (
        <div role="tabpanel" aria-label="Dashboard" className="space-y-6">
          {/* Primary Platform Metrics */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[var(--editorial-highlight)]" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Ringkasan Platform &amp; Aktivitas
                </h2>
              </div>
              <Badge tone={isCloudAnalytics ? 'success' : 'neutral'}>
                {isCloudAnalytics ? 'Data Cloud Real-time' : 'Ringkasan Workspace Lokal'}
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
              {[
                {
                  label: 'User Terdaftar',
                  value: isCloudAnalytics ? formatNumber(platformAnalytics.totals.users) : '—',
                  sub: isCloudAnalytics ? 'Akun Google aktif' : 'Butuh SQL 019',
                },
                {
                  label: 'Total Decks',
                  value: formatNumber(
                    isCloudAnalytics ? platformAnalytics.totals.projects : localStats?.totalProjects ?? 0
                  ),
                  sub: isCloudAnalytics
                    ? `${localStats?.totalProjects ?? 0} di perangkat ini`
                    : `${localStats?.totalSlides ?? 0} total slide`,
                },
                {
                  label: 'Brand Vault',
                  value: isCloudAnalytics ? formatNumber(platformAnalytics.totals.brands) : '—',
                  sub: 'Brand tersimpan cloud',
                },
                {
                  label: 'Chat Aktif (24j)',
                  value: formatNumber(
                    isCloudAnalytics
                      ? platformAnalytics.totals.chatSessions24h
                      : localStats?.activeChatSessions24h ?? 0
                  ),
                  sub: `${formatNumber(localStats?.totalChatMessages ?? 0)} pesan lokal`,
                },
                {
                  label: 'Ideation & Reels',
                  value: isCloudAnalytics
                    ? formatNumber(
                        platformAnalytics.totals.ideationBoards + platformAnalytics.totals.videoScripts
                      )
                    : '—',
                  sub: isCloudAnalytics
                    ? `${platformAnalytics.totals.ideationBoards} ide • ${platformAnalytics.totals.videoScripts} script`
                    : 'Papan ide & script video',
                },
                {
                  label: 'Review Links',
                  value: isCloudAnalytics
                    ? formatNumber(platformAnalytics.totals.clientReviewLinks)
                    : '—',
                  sub: `Token AI: ${formatNumber(localStats?.totalSessionTokens ?? 0)}`,
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4"
                >
                  <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {card.label}
                  </p>
                  <p className="mt-1.5 text-2xl font-bold text-[var(--text-primary)]">{card.value}</p>
                  <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">{card.sub}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Interactive Dashboard Charts */}
          <AdminDashboardCharts
            platformAnalytics={platformAnalytics}
            localStats={localStats}
          />

          {/* Feature Control Status Cards & Quick Links */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                    <Key className="h-4 w-4 text-[var(--editorial-highlight)]" />
                    Early Access Gate
                  </span>
                  <Badge tone={eaConfig.gateEnabled ? 'warning' : 'success'}>
                    {eaConfig.gateEnabled ? 'Gate AKTIF' : 'OFF (Publik)'}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {eaConfig.links.length} link undangan tercatat ({eaConfig.links.filter((l) => l.active).length} aktif). Kelola kode akses &amp; pantau pemakaiannya.
                </p>
              </div>
              <div className="mt-4">
                <Button size="xs" variant="outline" onClick={() => setActiveTab('early-access')}>
                  <span>Kelola Early Access</span>
                </Button>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                    <Megaphone className="h-4 w-4 text-[var(--editorial-highlight)]" />
                    Broadcast What&apos;s New
                  </span>
                  <Badge tone={broadcastConfig.isActive ? 'success' : 'neutral'}>
                    {broadcastConfig.isActive ? 'Tayang ke User' : 'Tidak Aktif'}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {broadcastConfig.items.length} item pengumuman tersimpan • versi{' '}
                  <code className="font-mono">{broadcastConfig.versionTag || '-'}</code>.
                </p>
              </div>
              <div className="mt-4">
                <Button size="xs" variant="outline" onClick={() => setActiveTab('broadcast')}>
                  <span>Atur Broadcast</span>
                </Button>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                    <Images className="h-4 w-4 text-[var(--editorial-highlight)]" />
                    Tampilan Modal Login
                  </span>
                  <Badge tone="neutral">
                    {loginShowcase.mode === 'slideshow' ? 'Slideshow' : 'Foto Satuan'}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {loginShowcase.slides.length} foto panel kiri terunggah • ubah gambar/slideshow dan copywriting login kapan saja.
                </p>
              </div>
              <div className="mt-4">
                <Button size="xs" variant="outline" onClick={() => setActiveTab('app-settings')}>
                  <span>Edit Tampilan Login</span>
                </Button>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                    <Users className="h-4 w-4 text-[var(--editorial-highlight)]" />
                    Analitik Pemakaian &amp; User
                  </span>
                  <Badge tone={isCloudAnalytics ? 'success' : 'warning'}>
                    {isCloudAnalytics ? `${platformAnalytics.users.length} User` : 'Setup Needed'}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Lihat daftar akun terdaftar, aktivitas deck per user, brand voice, dan pemakaian token AI lokal.
                </p>
              </div>
              <div className="mt-4">
                <Button size="xs" variant="outline" onClick={() => setActiveTab('analytics')}>
                  <span>Buka Analitik &amp; User</span>
                </Button>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 2: ANALITIK PEMAKAIAN & USER */}
      {activeTab === 'analytics' ? (
        <div role="tabpanel" aria-label="Analitik dan User" className="space-y-6">
          {/* Cloud Users & Platform Usage Directory */}
          <section className="space-y-4 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[var(--editorial-highlight)]" />
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Analitik User &amp; Pemakaian Platform (Cloud)
                  </h2>
                  {isCloudAnalytics ? (
                    <Badge tone="success">{platformAnalytics.totals.users} User</Badge>
                  ) : null}
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Pantau akun terdaftar beserta jumlah deck, brand, ide, reels script, dan aktivitas login terakhirnya.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Cari nama atau email..."
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)]"
                  />
                </div>
                <select
                  aria-label="Urutkan daftar user"
                  value={userSort}
                  onChange={(e) => setUserSort(e.target.value as UserSortKey)}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="recent">Aktivitas Terbaru</option>
                  <option value="decks">Decks Terbanyak</option>
                  <option value="joined">Terbaru Gabung</option>
                </select>
              </div>
            </div>

            {platformAnalytics?.source !== 'cloud' ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-[var(--text-primary)]">
                <p className="font-semibold">Analitik Lintas Akun Belum Aktif</p>
                <p className="mt-0.5 text-[var(--text-secondary)]">
                  {platformAnalytics?.message ||
                    'Jalankan SQL migration 019_admin_platform_analytics.sql di Supabase dan login ulang Admin untuk melihat daftar user & pemakaian cloud.'}
                </p>
              </div>
            ) : (
              <>
                {/* Subscription Filter Sub-Tabs */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SlidingPillTrack
                    activeKey={userSubFilter}
                    className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1 text-xs"
                    pillClassName="rounded-lg bg-[var(--surface-primary)] shadow-2xs"
                  >
                    <button
                      type="button"
                      data-pill-active={userSubFilter === 'all' ? 'true' : undefined}
                      onClick={() => setUserSubFilter('all')}
                      className={cn(
                        'relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer',
                        userSubFilter === 'all'
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>Semua User ({userTabCounts.all})</span>
                    </button>

                    <button
                      type="button"
                      data-pill-active={userSubFilter === 'subscribed' ? 'true' : undefined}
                      onClick={() => setUserSubFilter('subscribed')}
                      className={cn(
                        'relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer',
                        userSubFilter === 'subscribed'
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      <Crown className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Berlangganan Pro ({userTabCounts.subscribed})</span>
                    </button>

                    <button
                      type="button"
                      data-pill-active={userSubFilter === 'expiring-soon' ? 'true' : undefined}
                      onClick={() => setUserSubFilter('expiring-soon')}
                      className={cn(
                        'relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer',
                        userSubFilter === 'expiring-soon'
                          ? 'text-amber-900'
                          : userTabCounts.expiringSoon > 0
                            ? 'text-amber-800 hover:text-amber-950'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      <Clock className="h-3.5 w-3.5 text-amber-600" />
                      <span>Mau Jatuh Tempo &lt;5 Hari</span>
                      <span
                        className={cn(
                          'rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold',
                          userTabCounts.expiringSoon > 0
                            ? 'bg-amber-500/20 text-amber-900'
                            : 'bg-[var(--surface-secondary)] text-[var(--text-muted)]'
                        )}
                      >
                        {userTabCounts.expiringSoon}
                      </span>
                    </button>
                  </SlidingPillTrack>
                </div>

                {filteredUsers.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--border-color)] p-6 text-center text-xs text-[var(--text-muted)]">
                    {userSearch.trim()
                      ? 'Tidak ada user yang cocok dengan kata kunci pencarian.'
                      : userSubFilter === 'subscribed'
                        ? 'Belum ada user dengan paket Pro aktif saat ini.'
                        : userSubFilter === 'expiring-soon'
                          ? 'Belum ada member Pro yang masa aktifnya kurang dari 5 hari.'
                          : 'Belum ada user permanen terdaftar di Supabase.'}
                  </p>
                ) : (
                  <div className="max-h-[520px] overflow-auto rounded-xl border border-[var(--border-color)] cs-scroller">
                    <table className="w-full min-w-[980px] border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-[var(--surface-secondary)] shadow-2xs">
                        <tr className="border-b border-[var(--border-color)] text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          <th className="px-3.5 py-2.5">User</th>
                          <th className="px-3 py-2.5">Status Paket</th>
                          <th className="px-3 py-2.5">Mulai / Berakhir</th>
                          <th className="px-3 py-2.5 text-right">Decks</th>
                          <th className="px-3 py-2.5 text-right">Brands</th>
                          <th className="px-3 py-2.5 text-right">Ideation</th>
                          <th className="px-3 py-2.5 text-right">Reels Script</th>
                          <th className="px-3 py-2.5 text-right">Review Link</th>
                          <th className="px-3.5 py-2.5">Gabung</th>
                          <th className="px-3.5 py-2.5">Aktivitas Terakhir</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-color)]/70">
                        {filteredUsers.map(({ user: u, sub, isExpired, isActivePro, isExpiringSoon, remainingLabel }) => {
                          return (
                            <tr key={u.id} className="hover:bg-[var(--surface-secondary)]/50">
                              <td className="px-3.5 py-2.5">
                                <div className="flex items-center gap-2.5">
                                  {u.avatarUrl ? (
                                    <img
                                      src={u.avatarUrl}
                                      alt={u.displayName}
                                      referrerPolicy="no-referrer"
                                      className="h-7 w-7 shrink-0 rounded-full object-cover"
                                    />
                                  ) : (
                                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-color)] text-[11px] font-bold text-[var(--accent-foreground)]">
                                      {u.displayName.charAt(0).toUpperCase()}
                                    </span>
                                  )}
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold text-[var(--text-primary)]">
                                      {u.displayName}
                                    </p>
                                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                                      {u.email}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-2.5">
                                {isActivePro && sub ? (
                                  <Badge tone="success" className="gap-1">
                                    <Crown className="h-3 w-3" />
                                    <span>{sub.tierName}</span>
                                  </Badge>
                                ) : isExpired || sub?.status === 'expired' ? (
                                  <Badge tone="warning">Expired</Badge>
                                ) : sub?.status === 'revoked' ? (
                                  <Badge tone="danger">Dicabut</Badge>
                                ) : (
                                  <Badge tone="neutral">Free</Badge>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-[11px]">
                                {sub && sub.tierId !== 'free' ? (
                                  <div className="space-y-0.5">
                                    <p className="text-[var(--text-secondary)]">
                                      Mulai: <span className="font-medium text-[var(--text-primary)]">{formatShortDate(sub.startsAt)}</span>
                                    </p>
                                    <p className="text-[var(--text-muted)]">
                                      Habis:{' '}
                                      <span
                                        className={cn(
                                          'font-medium',
                                          isExpired ? 'text-rose-600' : 'text-[var(--text-primary)]'
                                        )}
                                      >
                                        {sub.expiresAt ? formatShortDate(sub.expiresAt) : 'Lifetime'}
                                      </span>
                                    </p>
                                    {isExpiringSoon && remainingLabel ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                                        <Clock className="h-2.5 w-2.5" />
                                        {remainingLabel}
                                      </span>
                                    ) : null}
                                  </div>
                                ) : (
                                  <span className="text-[var(--text-muted)]">—</span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono font-semibold text-[var(--text-primary)]">
                                {formatNumber(u.projectsCount)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono text-[var(--text-secondary)]">
                                {formatNumber(u.brandsCount)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono text-[var(--text-secondary)]">
                                {formatNumber(u.ideationsCount)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono text-[var(--text-secondary)]">
                                {formatNumber(u.scriptsCount)}
                              </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[var(--text-secondary)]">
                            {formatNumber(u.reviewLinksCount)}
                          </td>
                          <td className="px-3.5 py-2.5 text-[11px] text-[var(--text-muted)]">
                            {formatDateTime(u.createdAt)}
                          </td>
                          <td className="px-3.5 py-2.5 text-[11px] text-[var(--text-secondary)]">
                            {formatDateTime(u.lastSignInAt || u.lastProjectAt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
              </>
            )}
          </section>

          {/* Local Workspace Telemetry & AI Provider Breakdown */}
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5">
            <AdminPanel section="usage" hideHeader />
          </div>
        </div>
      ) : null}

      {/* TAB 3: EARLY ACCESS & UNDANGAN */}
      {activeTab === 'early-access' ? (
        <div
          role="tabpanel"
          aria-label="Early Access"
          className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5"
        >
          <AdminPanel section="early-access" hideHeader />
        </div>
      ) : null}

      {/* TAB 4: BROADCAST WHAT'S NEW */}
      {activeTab === 'broadcast' ? (
        <div role="tabpanel" aria-label="Broadcast">
          <AdminPanel section="broadcast" hideHeader />
        </div>
      ) : null}

      {/* TAB 5: PENGATURAN APP & TAMPILAN LOGIN */}
      {activeTab === 'app-settings' ? (
        <div role="tabpanel" aria-label="Pengaturan App" className="space-y-6">
          {/* Login Modal Showcase Manager */}
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5">
            <AdminPanel section="login-showcase" hideHeader />
          </div>

          {/* App Defaults & Developer Controls */}
          <section className="space-y-5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 text-xs">
            <div className="flex items-start gap-2.5">
              <SlidersHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Pengaturan Aplikasi &amp; Preferensi Global
                </h2>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Sesuaikan tema bawaan aplikasi, nama tampilan fallback, format ekspor default, serta diagnostik backend.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Theme & Display Name */}
              <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-4">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <Palette className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                  <span>Tema Aplikasi Default</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {APP_THEME_PRESETS.map((preset) => {
                    const active = settings.themeId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          void setTheme(preset.id);
                          pushToast({ title: `Tema diubah ke ${preset.name}`, variant: 'success' });
                        }}
                        className={cn(
                          'flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-[11px] font-medium transition cursor-pointer',
                          active
                            ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold'
                            : 'border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                          style={{ backgroundColor: preset.preview.accent }}
                        />
                        <span className="truncate">{preset.name}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5 pt-2">
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                    Display Name Workspace
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={defaultNameInput}
                      onChange={(e) => setDefaultNameInput(e.target.value)}
                      placeholder="Creator"
                      className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                    />
                    <Button
                      size="xs"
                      onClick={() => {
                        void updateSettings({ displayName: defaultNameInput.trim() || 'Creator' });
                        pushToast({ title: 'Display name diperbarui', variant: 'success' });
                      }}
                    >
                      Simpan
                    </Button>
                  </div>
                </div>
              </div>

              {/* Export & Diagnostics */}
              <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-4">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                  <span>Format Export Default &amp; Diagnostik</span>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {(['zip', 'png', 'jpg', 'pdf'] as const).map((fmt) => (
                    <Button
                      key={fmt}
                      size="xs"
                      variant={settings.exportDefaults.format === fmt ? 'primary' : 'outline'}
                      onClick={() => {
                        void updateSettings({
                          exportDefaults: { ...settings.exportDefaults, format: fmt as ExportFormat },
                        });
                        pushToast({ title: `Format export default: ${fmt.toUpperCase()}`, variant: 'info' });
                      }}
                      className="uppercase"
                    >
                      {fmt}
                    </Button>
                  ))}
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                      <Cloud className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                      Backend Supabase
                    </span>
                    <Badge tone={supabaseCfg.source !== 'none' ? 'success' : 'neutral'}>
                      Source: {supabaseCfg.source}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Google Auth:{' '}
                    {authStatus === 'authenticated' && authUser
                      ? `${authUser.displayName} (${authUser.email || authUser.uid})`
                      : 'Belum login akun Google (Admin Bypass aktif)'}
                  </p>
                  {supabaseStatus ? (
                    <p
                      className={cn(
                        'inline-flex items-center gap-1.5 text-[11px] font-medium',
                        supabaseStatus.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'
                      )}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>{supabaseStatus.message}</span>
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={testingSupabase}
                      onClick={() => void handleTestSupabase()}
                    >
                      {testingSupabase ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Database className="h-3 w-3" />
                      )}
                      <span>Test Koneksi Supabase</span>
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => navigate('/settings')}
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>Buka Settings Workspace</span>
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            {/* Backup & Restore */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-4">
              <div>
                <p className="font-semibold text-[var(--text-primary)]">Backup &amp; Restore Data Lokal</p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Unduh seluruh project, brand, &amp; content library lokal ke JSON atau pulihkan dari arsip.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="xs" variant="outline" onClick={() => void handleExportBackup()}>
                  <Download className="h-3.5 w-3.5" />
                  <span>Export JSON</span>
                </Button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Restore JSON</span>
                  <input
                    type="file"
                    accept="application/json"
                    className="hidden"
                    onChange={(e) => void handleImportBackup(e)}
                  />
                </label>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {activeTab === 'pro-members' ? <AdminProPackageTab view="members" /> : null}
      {activeTab === 'managed-ai' ? <AdminManagedAiTab /> : null}
      {activeTab === 'pro-package' ? <AdminProPackageTab view="settings" /> : null}
    </div>
  );
}

export default AdminConsolePage;
