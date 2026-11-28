import { lazy, Suspense, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { saveAs } from 'file-saver';
import { Check, Cloud, Download, HelpCircle, RefreshCw, ShieldCheck, Sparkles, Trash2, Upload, User, X } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { AgentSkillsManager } from '@/components/settings/AgentSkillsManager';

const AdminLoginModal = lazy(() =>
  import('@/components/modals/AdminLoginModal').then((m) => ({ default: m.AdminLoginModal }))
);
const AdminPanel = lazy(() =>
  import('@/components/settings/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);
import { PersonalApiKeyManager } from '@/components/settings/PersonalApiKeyManager';
import { APP_THEME_PRESETS } from '@/constants/themes';
import { isAdminAuthenticated } from '@/services/admin/adminService';
import { AI_PROVIDER_REGISTRY } from '@/services/ai/aiService';
import {
  CLOUD_PROVIDER_CATALOG,
  getSelectableModelsForProvider,
  refreshConnectedProviderModels,
} from '@/services/ai/byokStorage';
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

type DrawerTab = 'profile' | 'ai-sync' | 'export' | 'admin';

export function SettingsDrawer({
  open,
  onClose,
  initialTab,
}: {
  open: boolean;
  onClose: () => void;
  initialTab?: DrawerTab;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  // Stable ref so the mount-only event listener always calls the latest onClose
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

  // Sync <dialog> open/close state with the `open` prop.
  // We deliberately do NOT call onClose() inside the native 'close' event
  // to avoid an infinite loop where React closes the dialog → 'close' fires →
  // onClose() changes `open` → effect runs again.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          // already open or not in DOM — ignore
        }
      }
    } else {
      if (dialog.open) {
        try {
          dialog.close();
        } catch {
          // already closed — ignore
        }
      }
    }
  }, [open]);

  // Attach event listeners once (not on every open/onClose change).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    // Escape key → cancel event → call parent onClose
    const handleCancel = (e: Event) => {
      e.preventDefault();
      onCloseRef.current();
    };

    // Click-outside via backdrop hit-test
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) onCloseRef.current();
      pressedOutside = false;
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);

    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // mount-only — uses stable ref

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

  return (
    <>
      <dialog ref={dialogRef} aria-label="Workspace Settings" className="cs-drawer-dialog">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-color)] px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Workspace Settings</h2>
              {isAdmin ? <Badge tone="success">Admin</Badge> : null}
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Profil, tema tampilan, AI &amp; backup lokal
              <span
                role="presentation"
                onClick={() => {
                  if (isAdmin) {
                    setTab('admin');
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
          <button
            type="button"
            autoFocus
            aria-label="Close settings"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Drawer Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-[var(--border-color)] bg-[var(--surface-secondary)] px-5 py-2">
          {(
            [
              ['profile', 'Profile & Theme', User],
              ['ai-sync', 'AI & Sync', Sparkles],
              ['export', 'Export', Download],
              ...(isAdmin ? ([['admin', 'Admin', ShieldCheck]] as const) : []),
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors cs-focus cursor-pointer',
                tab === id
                  ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Drawer Scrollable Body */}
        <div className="cs-scroller flex-1 space-y-6 overflow-y-auto px-5 py-5">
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
                <div className="grid grid-cols-1 gap-2">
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

                <AgentSkillsManager />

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

          {tab === 'admin' && isAdmin ? (
            <Suspense fallback={null}>
              <AdminPanel onLoggedOut={() => setTab('profile')} />
            </Suspense>
          ) : null}
        </div>
      </dialog>

      {adminLoginOpen ? (
        <Suspense fallback={null}>
          <AdminLoginModal
            open={adminLoginOpen}
            onClose={() => setAdminLoginOpen(false)}
            onSuccess={() => {
              setIsAdmin(true);
              setTab('admin');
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
