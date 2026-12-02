import { lazy, Suspense, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { saveAs } from 'file-saver';
import {
  Activity,
  BookOpen,
  Check,
  Cloud,
  Download,
  HelpCircle,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { SlidingPillTrack } from '@/components/common/SlidingPillTrack';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { AgentSkillsManager } from '@/components/settings/AgentSkillsManager';

const AdminLoginModal = lazy(() =>
  import('@/components/modals/AdminLoginModal').then((m) => ({ default: m.AdminLoginModal }))
);
import { PersonalApiKeyManager } from '@/components/settings/PersonalApiKeyManager';
import { APP_THEME_PRESETS } from '@/constants/themes';
import { isAdminAuthenticated } from '@/services/admin/adminService';
import { AI_PROVIDER_REGISTRY } from '@/services/ai/aiService';
import {
  CLOUD_PROVIDER_CATALOG,
  getSelectableModelsForProvider,
  listConnectedProviderRecords,
  refreshConnectedProviderModels,
} from '@/services/ai/byokStorage';
import { FREE_TIER_LIMITS, getTodayQuotaDateKey } from '@/services/monetization/monetizationService';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { PROVIDER_MODELS } from '@/services/ai/providers/EdgeAIProvider';
import type { ProviderConnectionStatus } from '@/services/ai/types';
import { clearAllLocalData } from '@/services/storage/db';
import { isSupabaseConfigured } from '@/services/supabase/client';
import { exportWorkspaceBackupJson, importWorkspaceBackupJson, syncAllPendingProjects } from '@/services/sync/syncEngine';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { ExportFormat } from '@/services/export/exportEngine';
import type { AIProviderId, CustomThemeTokens } from '@/types/settings';
import { cn } from '@/utils/cn';

type DrawerTab = 'profile' | 'ai-sync' | 'skills' | 'export';

export function SettingsDrawer({
  open,
  onClose,
  initialTab,
}: {
  open: boolean;
  onClose: () => void;
  initialTab?: DrawerTab;
}) {
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const updateCustomTheme = useSettingsStore((s) => s.updateCustomTheme);

  const loadProjects = useProjectsStore((s) => s.loadProjects);
  const pushToast = useToastStore((s) => s.pushToast);

  const [tab, setTab] = useState<DrawerTab>('profile');
  const [nameInput, setNameInput] = useState(settings.displayName);
  const [providerStatuses, setProviderStatuses] = useState<ProviderConnectionStatus[]>([]);
  const [checkingAi, setCheckingAi] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(() => isAdminAuthenticated());
  const [adminLoginOpen, setAdminLoginOpen] = useState(false);
  const [, setModelsRevision] = useState(0);

  useEffect(() => {
    const syncAdmin = () => setIsAdmin(isAdminAuthenticated());
    const syncModels = () => setModelsRevision((v) => v + 1);
    window.addEventListener('carousel:admin-updated', syncAdmin);
    window.addEventListener('carousel:ai-keys-updated', syncModels);
    return () => {
      window.removeEventListener('carousel:admin-updated', syncAdmin);
      window.removeEventListener('carousel:ai-keys-updated', syncModels);
    };
  }, []);

  useEffect(() => {
    if (open && initialTab) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    setNameInput(settings.displayName);
  }, [settings.displayName]);

  // Close on Escape key when open
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const handleCheckProviders = async () => {
    setCheckingAi(true);
    try {
      await refreshConnectedProviderModels({ force: true });
      const results = await Promise.all([
        ...CLOUD_PROVIDER_CATALOG.map((p) =>
          AI_PROVIDER_REGISTRY[p.id].checkStatus(settings.ai.models[p.id] || p.defaultModel)
        ),
        AI_PROVIDER_REGISTRY['prompt-only'].checkStatus('local-structured-engine'),
      ]);
      setProviderStatuses(results);
    } finally {
      setCheckingAi(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const summary = await syncAllPendingProjects();
      await loadProjects();
      if (!summary.offline) {
        await updateSettings({ sync: { ...settings.sync, lastSyncedAt: new Date().toISOString() } });
      }
      pushToast({
        title: summary.offline ? 'Local-first mode' : 'Sync finished',
        description: summary.message,
        variant: summary.conflictCount > 0 ? 'warning' : 'info',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleBackupExport = async () => {
    const json = await exportWorkspaceBackupJson();
    saveAs(
      new Blob([json], { type: 'application/json;charset=utf-8' }),
      `carousel-studio-backup-${new Date().toISOString().slice(0, 10)}.json`
    );
    pushToast({ title: 'Workspace backup exported', variant: 'success' });
  };

  const handleBackupImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const count = await importWorkspaceBackupJson(await file.text());
      await loadProjects();
      pushToast({ title: `Restored ${count} project(s)`, variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Backup restore failed',
        description: err instanceof Error ? err.message : 'Invalid JSON backup',
        variant: 'error',
      });
    } finally {
      e.target.value = '';
    }
  };

  const NAV_ITEMS = [
    {
      id: 'profile' as const,
      label: 'Profile & Theme',
      subtitle: 'Nama, tema & tampilan',
      icon: User,
      badgeBg: 'bg-sky-500/15 text-sky-700',
    },
    {
      id: 'ai-sync' as const,
      label: 'AI & Usage',
      subtitle: 'Provider API, token & sync',
      icon: Sparkles,
      badgeBg: 'bg-emerald-500/15 text-emerald-700',
    },
    {
      id: 'skills' as const,
      label: 'AI Skills',
      subtitle: 'Skill aktif & 160 library role',
      icon: BookOpen,
      badgeBg: 'bg-violet-500/15 text-violet-700',
    },
    {
      id: 'export' as const,
      label: 'Export & Defaults',
      subtitle: 'Format, JPG & JSON',
      icon: Download,
      badgeBg: 'bg-amber-500/15 text-amber-700',
    },
  ];

  const activeNav = NAV_ITEMS.find((n) => n.id === tab) || NAV_ITEMS[0];

  if (!open && !adminLoginOpen && !clearConfirmOpen) {
    return null;
  }

  return (
    <>
      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Workspace Settings"
          onClick={onClose}
          className="cs-backdrop-in fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="cs-modal-in flex h-[90dvh] sm:h-[82vh] max-h-[820px] w-full max-w-5xl flex-col md:flex-row overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] shadow-2xl"
          >
            {/* macOS / iOS Left Navigation Sidebar (desktop md+) */}
            <aside className="hidden md:flex w-64 shrink-0 flex-col justify-between border-r border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-4">
              <div className="space-y-4">
                <div className="px-2 pt-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
                      Settings
                    </h2>
                    {isAdmin ? <Badge tone="success">Admin</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    Profil, tema, AI &amp; backup lokal
                    <span
                      role="presentation"
                      onClick={() => {
                        if (isAdmin) {
                          onClose();
                          window.dispatchEvent(new CustomEvent('carousel:open-admin'));
                        } else {
                          setAdminLoginOpen(true);
                        }
                      }}
                      className="inline cursor-default select-none"
                    >
                      .
                    </span>
                  </p>
                </div>

                <nav aria-label="Settings sections" className="space-y-1">
                  {NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setTab(item.id)}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors duration-150 cs-focus cursor-pointer',
                          active
                            ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-xs ring-1 ring-[var(--border-color)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--surface-primary)]/60 hover:text-[var(--text-primary)]'
                        )}
                      >
                        <span
                          className={cn(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl',
                            active
                              ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                              : item.badgeBg
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold leading-tight">
                            {item.label}
                          </span>
                          <span className="mt-0.5 block truncate text-[10.5px] text-[var(--text-muted)]">
                            {item.subtitle}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="rounded-2xl border border-[var(--border-color)]/80 bg-[var(--surface-primary)]/80 px-3 py-2.5 text-[11px] text-[var(--text-muted)]">
                <p className="font-semibold text-[var(--text-primary)] truncate">
                  {settings.displayName || 'Creator'}
                </p>
                <p className="mt-0.5 text-[10.5px]">
                  {isSupabaseConfigured() ? 'Cloud Sync aktif' : 'Penyimpanan lokal'}
                </p>
              </div>
            </aside>

            {/* Right Detail Pane (Full width on mobile, flexible on desktop) */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {/* Top Header Bar */}
              <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-color)] bg-[var(--surface-primary)] px-5 py-3.5 sm:px-7">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-sm sm:text-base font-bold text-[var(--text-primary)]">
                      {activeNav.label}
                    </h2>
                    {isAdmin ? (
                      <span className="md:hidden">
                        <Badge tone="success">Admin</Badge>
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {activeNav.subtitle}
                    <span
                      role="presentation"
                      onClick={() => {
                        if (isAdmin) {
                          onClose();
                          window.dispatchEvent(new CustomEvent('carousel:open-admin'));
                        } else {
                          setAdminLoginOpen(true);
                        }
                      }}
                      className="inline md:hidden cursor-default select-none"
                    >
                      .
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  autoFocus
                  aria-label="Close settings"
                  onClick={onClose}
                  className="cs-press inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Mobile Segmented Tabs (shown on < md) */}
              <div className="shrink-0 border-b border-[var(--border-color)] bg-[var(--surface-secondary)]/50 px-4 py-2 md:hidden">
                <SlidingPillTrack
                  activeKey={tab}
                  className="flex items-center gap-1 rounded-xl bg-[var(--surface-secondary)] p-1 text-xs"
                  pillClassName="rounded-lg bg-[var(--surface-primary)] shadow-2xs"
                >
                  {NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-pill-active={tab === item.id ? 'true' : undefined}
                        onClick={() => setTab(item.id)}
                        className={cn(
                          'relative z-10 flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition-colors cursor-pointer',
                          tab === item.id ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span className="truncate">{item.label.split(' ')[0]}</span>
                      </button>
                    );
                  })}
                </SlidingPillTrack>
              </div>

              {/* Spacious Scrollable Settings Body */}
              <div className="cs-scroller flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
          {tab === 'profile' ? (
            <>
              <section className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Display Name
                </h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    aria-label="Your display name"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="Dinur"
                    className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                  <Button
                    size="sm"
                    onClick={() => {
                      void updateSettings({ displayName: nameInput.trim() || 'Creator' });
                      pushToast({ title: 'Name updated', variant: 'success' });
                    }}
                  >
                    Save
                  </Button>
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Appearance Theme
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {APP_THEME_PRESETS.map((t) => {
                    const active = settings.themeId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => void setTheme(t.id)}
                        className={cn(
                          'flex items-center justify-between rounded-2xl border p-3 text-left transition-colors cs-focus cursor-pointer',
                          active
                            ? 'border-[var(--accent-color)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border-color)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-elevated)]'
                        )}
                      >
                        <div className="min-w-0 pr-3">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-[var(--text-primary)]">{t.name}</span>
                            {active ? <Check className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" /> : null}
                          </div>
                          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{t.description}</p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          {[t.preview.bg, t.preview.accent].map((hex, i) => (
                            <span
                              key={i}
                              className="h-5 w-5 rounded-full border border-black/15"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => void setTheme('custom')}
                    className={cn(
                      'flex items-center justify-between rounded-2xl border p-3 text-left transition-colors cs-focus cursor-pointer',
                      settings.themeId === 'custom'
                        ? 'border-[var(--accent-color)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-color)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-elevated)]'
                    )}
                  >
                    <div>
                      <span className="text-xs font-semibold text-[var(--text-primary)]">Custom Colors</span>
                      <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                        Sesuaikan palet warna workspace sendiri.
                      </p>
                    </div>
                    {settings.themeId === 'custom' ? (
                      <Check className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                    ) : null}
                  </button>
                </div>

                {settings.themeId === 'custom' ? (
                  <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3">
                    {(
                      [
                        ['appBackground', 'Canvas Bg'],
                        ['surfacePrimary', 'Surface'],
                        ['textPrimary', 'Primary Ink'],
                        ['accentColor', 'Accent'],
                      ] as Array<[keyof CustomThemeTokens, string]>
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center justify-between gap-2 text-xs">
                        <span>{label}</span>
                        <input
                          type="color"
                          value={settings.customTheme[key]}
                          onChange={(e) => void updateCustomTheme({ [key]: e.target.value })}
                          className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
                        />
                      </label>
                    ))}
                  </div>
                ) : null}
              </section>

              <section className="space-y-2 border-t border-[var(--border-color)] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Panduan Workspace
                </h3>
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3 text-xs">
                  <span className="text-[var(--text-secondary)]">
                    Lihat ulang langkah setup API, tema, skill AI &amp; export.
                  </span>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      onClose();
                      window.dispatchEvent(new CustomEvent('carousel:open-setup-tutorial'));
                    }}
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    <span>Buka Panduan Setup</span>
                  </Button>
                </div>
              </section>
            </>
          ) : null}

          {tab === 'ai-sync' ? (
            <>
              <section className="space-y-4">
                <PersonalApiKeyManager onConnected={() => void handleCheckProviders()} />

                {/* Analitik Pemakaian AI & Kuota Paket */}
                {(() => {
                  const connected = listConnectedProviderRecords();
                  const totalSessionTokens = connected.reduce(
                    (acc, item) => acc + (item.record.quota?.sessionTokensUsed || 0),
                    0
                  );
                  const totalModels = connected.reduce(
                    (acc, item) => acc + (item.record.availableModels?.length || 1),
                    0
                  );
                  const mon = useMonetizationStore.getState();
                  const restricted = mon.isFreeRestricted();
                  const msgUsed = mon.counters['assistant_msg']?.usedCount ?? 0;
                  const deckUsed =
                    mon.counters[`deck_daily:${getTodayQuotaDateKey()}`]?.usedCount ?? 0;
                  const textUsed = mon.counters['text_generate']?.usedCount ?? 0;
                  const ideationUsed = mon.counters['ideation_create']?.usedCount ?? 0;

                  return (
                    <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/45 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Activity className="h-4 w-4 text-[var(--editorial-highlight)]" />
                          <div>
                            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                              Analitik Pemakaian AI &amp; Kuota
                            </h3>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              Ringkasan provider aktif, konsumsi token sesi, dan status kuota paket.
                            </p>
                          </div>
                        </div>
                        <span
                          className={cn(
                            'rounded-full px-2.5 py-0.5 text-[10.5px] font-bold',
                            !restricted
                              ? 'bg-emerald-500/15 text-emerald-800'
                              : 'bg-amber-500/15 text-amber-800'
                          )}
                        >
                          {!restricted
                            ? `${mon.subscription.tierName !== 'Free' ? mon.subscription.tierName : 'Pro'} · Unlimited`
                            : 'Paket Free'}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2.5">
                          <p className="text-[10px] font-medium text-[var(--text-muted)]">Provider Aktif</p>
                          <p className="mt-0.5 text-base font-bold text-[var(--text-primary)]">
                            {connected.length}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2.5">
                          <p className="text-[10px] font-medium text-[var(--text-muted)]">Model Siap Pakai</p>
                          <p className="mt-0.5 text-base font-bold text-[var(--text-primary)]">
                            {totalModels}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2.5">
                          <p className="text-[10px] font-medium text-[var(--text-muted)]">Token Sesi Ini</p>
                          <p className="mt-0.5 font-mono text-sm font-bold text-[var(--text-primary)]">
                            {totalSessionTokens.toLocaleString('id-ID')}
                          </p>
                        </div>
                      </div>

                      {restricted ? (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-[11px]">
                          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1.5">
                            <p className="text-[10px] text-[var(--text-muted)]">Pesan AI</p>
                            <p className="font-mono font-bold text-[var(--text-primary)]">
                              {msgUsed}/{FREE_TIER_LIMITS.assistantMessagesPerWindow}
                            </p>
                          </div>
                          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1.5">
                            <p className="text-[10px] text-[var(--text-muted)]">Deck / Hari</p>
                            <p className="font-mono font-bold text-[var(--text-primary)]">
                              {deckUsed}/{FREE_TIER_LIMITS.maxDecksPerDay}
                            </p>
                          </div>
                          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1.5">
                            <p className="text-[10px] text-[var(--text-muted)]">Generate Teks</p>
                            <p className="font-mono font-bold text-[var(--text-primary)]">
                              {textUsed}/{FREE_TIER_LIMITS.maxTextPlatformGenerates}
                            </p>
                          </div>
                          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1.5">
                            <p className="text-[10px] text-[var(--text-muted)]">Ideation</p>
                            <p className="font-mono font-bold text-[var(--text-primary)]">
                              {ideationUsed}/{FREE_TIER_LIMITS.maxIdeations}
                            </p>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })()}

                <div className="space-y-3 border-t border-[var(--border-color)] pt-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      AI Workflow Mode &amp; Default Model
                    </h3>
                    <Button size="xs" variant="outline" disabled={checkingAi} onClick={() => void handleCheckProviders()}>
                      <RefreshCw className="h-3 w-3" />
                      Check Status
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {(['prompt', 'api'] as const).map((m) => (
                      <Button
                        key={m}
                        size="sm"
                        variant={settings.ai.mode === m ? 'primary' : 'outline'}
                        onClick={() => void updateSettings({ ai: { ...settings.ai, mode: m } })}
                      >
                        {m === 'prompt' ? 'Prompt Mode (Free)' : 'API Mode'}
                      </Button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-2.5">
                    <label className="text-xs text-[var(--text-secondary)]">
                      AI Provider
                      <select
                        value={settings.ai.defaultProvider}
                        onChange={(e) =>
                          void updateSettings({
                            ai: { ...settings.ai, defaultProvider: e.target.value as AIProviderId },
                          })
                        }
                        className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
                      >
                        {CLOUD_PROVIDER_CATALOG.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                        <option value="prompt-only">Cozel Agent (Local Built-in)</option>
                      </select>
                    </label>

                    {settings.ai.defaultProvider !== 'prompt-only' ? (
                      <label className="text-xs text-[var(--text-secondary)]">
                        Model
                        <select
                          value={settings.ai.models[settings.ai.defaultProvider]}
                          onChange={(e) =>
                            void updateSettings({
                              ai: {
                                ...settings.ai,
                                models: {
                                  ...settings.ai.models,
                                  [settings.ai.defaultProvider]: e.target.value,
                                },
                              },
                            })
                          }
                          className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
                        >
                          {getSelectableModelsForProvider(
                            settings.ai.defaultProvider,
                            PROVIDER_MODELS[settings.ai.defaultProvider]
                          ).map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label !== m.id ? `${m.label} (${m.id})` : m.id}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                  </div>

                  {providerStatuses.length > 0 ? (
                    <div className="space-y-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5 text-xs">
                      {providerStatuses
                        .filter((st) => st.available || st.provider === settings.ai.defaultProvider)
                        .map((st) => (
                          <div key={st.provider} className="flex items-center justify-between gap-2">
                            <span className="font-medium capitalize">{st.provider}</span>
                            <Badge tone={st.available ? 'success' : 'warning'}>{st.message}</Badge>
                          </div>
                        ))}
                    </div>
                  ) : null}
                </div>
              </section>

              <section className="space-y-3 border-t border-[var(--border-color)] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Cloud Sync &amp; Backup Lokal
                </h3>
                <div className="flex items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3 text-xs">
                  <div className="flex items-center gap-2">
                    <Cloud className="h-4 w-4 text-[var(--editorial-highlight)]" />
                    <span>{isSupabaseConfigured() ? 'Cloud Sync Otomatis Aktif' : 'Local IndexedDB Mode'}</span>
                  </div>
                  <Button size="xs" variant="outline" disabled={syncing} onClick={() => void handleSyncNow()}>
                    Sync
                  </Button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => void handleBackupExport()}>
                    <Download className="h-3.5 w-3.5" />
                    Export Backup
                  </Button>
                  <label className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-[var(--border-color)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Import Backup</span>
                    <input type="file" accept=".json,application/json" className="sr-only" onChange={handleBackupImport} />
                  </label>
                  <Button size="sm" variant="danger" onClick={() => setClearConfirmOpen(true)}>
                    <Trash2 className="h-3.5 w-3.5" />
                    Reset Data
                  </Button>
                </div>
              </section>
            </>
          ) : null}

          {tab === 'skills' ? (
            <section className="space-y-4">
              <AgentSkillsManager />
            </section>
          ) : null}

          {tab === 'export' ? (
            <section className="space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Default Export Preferences
              </h3>
              <div className="grid grid-cols-4 gap-2">
                {(['zip', 'png', 'jpg', 'pdf'] as const).map((fmt) => (
                  <Button
                    key={fmt}
                    size="sm"
                    variant={settings.exportDefaults.format === fmt ? 'primary' : 'outline'}
                    onClick={() =>
                      void updateSettings({
                        exportDefaults: { ...settings.exportDefaults, format: fmt as ExportFormat },
                      })
                    }
                    className="uppercase"
                  >
                    {fmt}
                  </Button>
                ))}
              </div>

              <label className="block text-xs text-[var(--text-secondary)]">
                JPG Quality ({settings.exportDefaults.jpgQuality}%)
                <input
                  type="range"
                  min={50}
                  max={100}
                  value={settings.exportDefaults.jpgQuality}
                  onChange={(e) =>
                    void updateSettings({
                      exportDefaults: {
                        ...settings.exportDefaults,
                        jpgQuality: Number(e.target.value),
                      },
                    })
                  }
                  className="mt-1.5 w-full"
                />
              </label>

              <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.exportDefaults.includeProjectJsonInZip}
                  onChange={(e) =>
                    void updateSettings({
                      exportDefaults: {
                        ...settings.exportDefaults,
                        includeProjectJsonInZip: e.target.checked,
                      },
                    })
                  }
                />
                <span>Include canonical JSON inside exported ZIP</span>
              </label>
            </section>
          ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {adminLoginOpen ? (
        <Suspense fallback={null}>
          <AdminLoginModal
            open={adminLoginOpen}
            onClose={() => setAdminLoginOpen(false)}
            onSuccess={() => {
              setAdminLoginOpen(false);
              setIsAdmin(true);
              onClose();
              window.dispatchEvent(new CustomEvent('carousel:open-admin'));
            }}
          />
        </Suspense>
      ) : null}

      <ConfirmDialog
        open={clearConfirmOpen}
        title="Reset seluruh data lokal?"
        description="Semua deck, asset, dan custom font lokal di perangkat ini akan dihapus permanen."
        confirmLabel="Reset Workspace"
        destructive
        onCancel={() => setClearConfirmOpen(false)}
        onConfirm={async () => {
          await clearAllLocalData();
          setClearConfirmOpen(false);
          window.location.reload();
        }}
      />
    </>
  );
}
