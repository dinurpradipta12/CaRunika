import { lazy, Suspense, useEffect, useState, type ChangeEvent } from 'react';
import { saveAs } from 'file-saver';
import {
  AlertTriangle,
  Briefcase,
  Cloud,
  Database,
  Download,
  Info,
  Keyboard,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Type,
  Upload,
  User,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { AgentSkillsManager } from '@/components/settings/AgentSkillsManager';

const AdminPanel = lazy(() =>
  import('@/components/settings/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);
import { PersonalApiKeyManager } from '@/components/settings/PersonalApiKeyManager';
import { APP_THEME_PRESETS, DEFAULT_CUSTOM_THEME } from '@/constants/themes';
import { FontManagerPanel } from '@/features/fonts/FontManagerPanel';
import { isAdminAuthenticated } from '@/services/admin/adminService';
import { AI_PROVIDER_REGISTRY } from '@/services/ai/aiService';
import { CLOUD_PROVIDER_CATALOG } from '@/services/ai/byokStorage';
import { PROVIDER_MODELS } from '@/services/ai/providers/EdgeAIProvider';
import type { ProviderConnectionStatus } from '@/services/ai/types';
import { clearAllLocalData, db, type SyncConflictRecord } from '@/services/storage/db';
import { isSupabaseConfigured } from '@/services/supabase/client';
import {
  exportWorkspaceBackupJson,
  importWorkspaceBackupJson,
  resolveProjectConflict,
  syncAllPendingProjects,
} from '@/services/sync/syncEngine';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { AIProviderId, CustomThemeTokens } from '@/types/settings';
import { cn } from '@/utils/cn';

type SettingsSection =
  | 'profile'
  | 'appearance'
  | 'typography'
  | 'fonts'
  | 'ai'
  | 'export'
  | 'sync'
  | 'brands'
  | 'shortcuts'
  | 'about'
  | 'admin';

const SECTIONS: Array<{ id: SettingsSection; label: string; icon: typeof User }> = [
  { id: 'profile', label: '1. Profile & Personalization', icon: User },
  { id: 'appearance', label: '2. Appearance', icon: Palette },
  { id: 'typography', label: '3. Typography', icon: Type },
  { id: 'fonts', label: '4. Font Manager', icon: Type },
  { id: 'ai', label: '5. AI Providers', icon: Sparkles },
  { id: 'export', label: '6. Export Preferences', icon: Download },
  { id: 'sync', label: '7. Storage & Sync', icon: Database },
  { id: 'brands', label: '8. Brand Defaults', icon: Briefcase },
  { id: 'shortcuts', label: '9. Keyboard Shortcuts', icon: Keyboard },
  { id: 'about', label: '10. About Application', icon: Info },
];

export default function SettingsPage() {
  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const updateCustomTheme = useSettingsStore((s) => s.updateCustomTheme);

  const brands = useBrandsStore((s) => s.brands);
  const loadProjects = useProjectsStore((s) => s.loadProjects);
  const pushToast = useToastStore((s) => s.pushToast);

  const [section, setSection] = useState<SettingsSection>('profile');
  const [nameInput, setNameInput] = useState(settings.displayName);
  const [providerStatuses, setProviderStatuses] = useState<ProviderConnectionStatus[]>([]);
  const [checkingAi, setCheckingAi] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [conflicts, setConflicts] = useState<SyncConflictRecord[]>([]);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(() => isAdminAuthenticated());

  useEffect(() => {
    const syncAdmin = () => setIsAdmin(isAdminAuthenticated());
    window.addEventListener('carousel:admin-updated', syncAdmin);
    return () => window.removeEventListener('carousel:admin-updated', syncAdmin);
  }, []);

  useEffect(() => {
    setNameInput(settings.displayName);
  }, [settings.displayName]);

  useEffect(() => {
    void db.syncConflicts.toArray().then(setConflicts);
  }, [section]);

  const handleCheckProviders = async () => {
    setCheckingAi(true);
    try {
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
      const remainingConflicts = await db.syncConflicts.toArray();
      setConflicts(remainingConflicts);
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
    pushToast({ title: 'Workspace backup downloaded', variant: 'success' });
  };

  const handleBackupImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importWorkspaceBackupJson(text);
      await loadProjects();
      pushToast({
        title: 'Backup restored',
        description: `Imported ${res.projectsImported} project(s) and ${res.brandsImported} brand(s).`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Invalid backup file',
        description: err instanceof Error ? err.message : 'Check JSON format.',
        variant: 'error',
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--text-primary)]">Settings</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          All global workspace preferences centralized in one place.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Category Navigation */}
        <nav
          aria-label="Settings categories"
          className="lg:col-span-3 space-y-1 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2.5 h-fit"
        >
          {[
            ...SECTIONS,
            ...(isAdmin
              ? ([{ id: 'admin', label: '11. Admin & Early Access', icon: ShieldCheck }] as const)
              : []),
          ].map((s) => {
            const Icon = s.icon;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer cs-focus',
                  section === s.id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-color)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Settings Pane */}
        <div className="lg:col-span-9 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-6 space-y-6">
          {section === 'profile' ? (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Profile &amp; Personalization</h2>
              <label className="block max-w-md text-xs font-medium text-[var(--text-secondary)]">
                Display Name (used in greeting)
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm text-[var(--text-primary)]"
                  />
                  <Button
                    onClick={() => {
                      void updateSettings({ displayName: nameInput.trim() || 'Creator' });
                      pushToast({ title: 'Display name updated', variant: 'success' });
                    }}
                  >
                    Save
                  </Button>
                </div>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.hideWelcomeModal}
                  onChange={(e) => void updateSettings({ hideWelcomeModal: e.target.checked })}
                />
                <span>Do not show welcome onboarding modal on startup</span>
              </label>
            </div>
          ) : null}

          {section === 'appearance' ? (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold">Appearance &amp; Theme</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Global CSS variable themes applied consistently across all panels, inputs, and dialogs.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {APP_THEME_PRESETS.map((theme) => {
                  const active = settings.themeId === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => void setTheme(theme.id)}
                      className={cn(
                        'rounded-2xl border p-4 text-left transition-all cursor-pointer',
                        active
                          ? 'border-[var(--accent-color)] ring-2 ring-[var(--accent-color)]/25'
                          : 'border-[var(--border-color)] hover:bg-[var(--surface-secondary)]'
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">{theme.name}</span>
                        <div className="flex gap-1">
                          <span className="h-4 w-4 rounded-full border border-black/15" style={{ background: theme.preview.bg }} />
                          <span className="h-4 w-4 rounded-full border border-black/15" style={{ background: theme.preview.accent }} />
                        </div>
                      </div>
                      <p className="mt-1.5 text-xs text-[var(--text-secondary)]">{theme.description}</p>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => void setTheme('custom')}
                  className={cn(
                    'rounded-2xl border p-4 text-left transition-all cursor-pointer',
                    settings.themeId === 'custom'
                      ? 'border-[var(--accent-color)] ring-2 ring-[var(--accent-color)]/25'
                      : 'border-[var(--border-color)] hover:bg-[var(--surface-secondary)]'
                  )}
                >
                  <span className="text-sm font-semibold text-[var(--text-primary)]">Custom Theme</span>
                  <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                    Customize every surface, text, border, input, sidebar, and accent token.
                  </p>
                </button>
              </div>

              {settings.themeId === 'custom' ? (
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">Custom Theme Tokens</h3>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => void updateCustomTheme(DEFAULT_CUSTOM_THEME)}
                    >
                      Reset Defaults
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {(
                      [
                        ['appBackground', 'Background'],
                        ['surfacePrimary', 'Surface'],
                        ['surfaceSecondary', 'Secondary Surface'],
                        ['textPrimary', 'Primary Text'],
                        ['textSecondary', 'Secondary Text'],
                        ['borderColor', 'Border'],
                        ['accentColor', 'Accent'],
                        ['inputBackground', 'Input Background'],
                        ['sidebarBackground', 'Sidebar Background'],
                      ] as Array<[keyof CustomThemeTokens, string]>
                    ).map(([tokenKey, label]) => (
                      <label key={tokenKey} className="text-xs text-[var(--text-secondary)]">
                        {label}
                        <div className="mt-1 flex items-center gap-2">
                          <input
                            type="color"
                            value={settings.customTheme[tokenKey]}
                            onChange={(e) => void updateCustomTheme({ [tokenKey]: e.target.value })}
                            className="h-8 w-10 rounded border border-[var(--border-color)] cursor-pointer"
                          />
                          <span className="font-mono text-[11px]">{settings.customTheme[tokenKey]}</span>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {section === 'typography' ? (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Default Typography</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <label className="text-xs text-[var(--text-secondary)]">
                  Default Heading Font
                  <input
                    type="text"
                    value={settings.typography.defaultHeadingFont}
                    onChange={(e) =>
                      void updateSettings({
                        typography: { ...settings.typography, defaultHeadingFont: e.target.value },
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm"
                  />
                </label>
                <label className="text-xs text-[var(--text-secondary)]">
                  Default Body Font
                  <input
                    type="text"
                    value={settings.typography.defaultBodyFont}
                    onChange={(e) =>
                      void updateSettings({
                        typography: { ...settings.typography, defaultBodyFont: e.target.value },
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm"
                  />
                </label>
                <label className="text-xs text-[var(--text-secondary)]">
                  Type Scale Ratio
                  <input
                    type="number"
                    step={0.05}
                    min={1.05}
                    max={1.6}
                    value={settings.typography.defaultScaleRatio}
                    onChange={(e) =>
                      void updateSettings({
                        typography: {
                          ...settings.typography,
                          defaultScaleRatio: Number(e.target.value) || 1.25,
                        },
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm"
                  />
                </label>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Tip: Upload custom TTF, OTF, WOFF, or WOFF2 fonts and set default pairings under section 4 (Font Manager).
              </p>
            </div>
          ) : null}

          {section === 'fonts' ? <FontManagerPanel /> : null}

          {section === 'ai' ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">AI Agent Connection &amp; Models</h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Hubungkan API key pribadi Anda langsung di browser agar AI Agent aktif tanpa perlu deploy Edge Function.
                  </p>
                </div>
                <Button variant="outline" size="sm" disabled={checkingAi} onClick={handleCheckProviders}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  {checkingAi ? 'Checking...' : 'Check Connection Status'}
                </Button>
              </div>

              <PersonalApiKeyManager onConnected={() => void handleCheckProviders()} />

              <AgentSkillsManager />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="text-xs text-[var(--text-secondary)]">
                  Operation Mode
                  <select
                    value={settings.ai.mode}
                    onChange={(e) =>
                      void updateSettings({ ai: { ...settings.ai, mode: e.target.value as 'api' | 'prompt' } })
                    }
                    className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm"
                  >
                    <option value="prompt">Prompt-Based Mode (No API Key Required)</option>
                    <option value="api">API Mode (Personal BYOK)</option>
                  </select>
                </label>

                <label className="text-xs text-[var(--text-secondary)]">
                  Default Provider
                  <select
                    value={settings.ai.defaultProvider}
                    onChange={(e) =>
                      void updateSettings({
                        ai: { ...settings.ai, defaultProvider: e.target.value as AIProviderId },
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm"
                  >
                    {CLOUD_PROVIDER_CATALOG.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                    <option value="prompt-only">Cozel Agent (Local Built-in)</option>
                  </select>
                </label>
              </div>

              {settings.ai.defaultProvider !== 'prompt-only' ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs text-[var(--text-secondary)]">
                    Model Default ({settings.ai.defaultProvider.toUpperCase()})
                    <select
                      value={settings.ai.models[settings.ai.defaultProvider]}
                      onChange={(e) => {
                        const pid = settings.ai.defaultProvider as Exclude<AIProviderId, 'prompt-only'>;
                        void updateSettings({
                          ai: {
                            ...settings.ai,
                            models: { ...settings.ai.models, [pid]: e.target.value },
                          },
                        });
                      }}
                      className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
                    >
                      {PROVIDER_MODELS[settings.ai.defaultProvider].map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : null}

              {providerStatuses.length > 0 ? (
                <div className="space-y-2">
                  {providerStatuses
                    .filter((st) => st.available || st.provider === settings.ai.defaultProvider)
                    .map((st) => (
                      <div
                        key={st.provider}
                        className="flex items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-semibold uppercase text-[var(--text-primary)]">{st.provider}</span>
                          <span className="ml-2 text-[var(--text-muted)]">({st.model})</span>
                          <p className="text-[var(--text-secondary)]">{st.message}</p>
                        </div>
                        <Badge tone={st.available ? 'success' : 'warning'}>
                          {st.available ? 'Connected' : 'Unavailable'}
                        </Badge>
                      </div>
                    ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {section === 'export' ? (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Export Preferences</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <label className="text-xs text-[var(--text-secondary)]">
                  Default Format
                  <select
                    value={settings.exportDefaults.format}
                    onChange={(e) =>
                      void updateSettings({
                        exportDefaults: {
                          ...settings.exportDefaults,
                          format: e.target.value as 'png' | 'jpg' | 'pdf' | 'zip',
                        },
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm"
                  >
                    <option value="png">PNG</option>
                    <option value="jpg">JPG</option>
                    <option value="pdf">PDF</option>
                    <option value="zip">ZIP Archive</option>
                  </select>
                </label>

                <label className="text-xs text-[var(--text-secondary)]">
                  Default Aspect Ratio
                  <select
                    value={settings.exportDefaults.aspectRatio}
                    onChange={(e) =>
                      void updateSettings({
                        exportDefaults: {
                          ...settings.exportDefaults,
                          aspectRatio: e.target.value as '4:5' | '1:1' | '9:16',
                        },
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm"
                  >
                    <option value="4:5">4:5 Portrait (1080×1350)</option>
                    <option value="1:1">1:1 Square (1080×1080)</option>
                    <option value="9:16">9:16 Story (1080×1920)</option>
                  </select>
                </label>

                <label className="text-xs text-[var(--text-secondary)]">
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
                    className="mt-3 w-full"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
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
                <span>Include canonical project JSON inside ZIP exports by default</span>
              </label>
            </div>
          ) : null}

          {section === 'sync' ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">Storage &amp; Supabase Sync</h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Local-first IndexedDB storage works 100% offline. Cloud sync uses silent anonymous auth when configured.
                  </p>
                </div>
                <Badge tone={isSupabaseConfigured() ? 'success' : 'neutral'}>
                  {isSupabaseConfigured() ? 'Supabase Connected' : 'Local-Only Active'}
                </Badge>
              </div>

              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-4 text-xs text-[var(--text-secondary)] space-y-1.5">
                <p className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Cloud className="h-4 w-4 text-[var(--accent-color)]" />
                  Anonymous Cloud Identity Notice
                </p>
                <p>
                  Because Carousel Studio requires zero manual login, Supabase uses silent anonymous authentication tied to this browser profile. Switching browsers or clearing site data cannot recover anonymous cloud records unless you export a workspace JSON backup below.
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <Button disabled={syncing} onClick={() => void handleSyncNow()}>
                  <RefreshCw className="h-4 w-4" />
                  {syncing ? 'Syncing...' : 'Sync Pending Projects'}
                </Button>
                <Button variant="outline" onClick={() => void handleBackupExport()}>
                  <Download className="h-4 w-4" />
                  Export Full Backup (.JSON)
                </Button>
                <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border-color)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer">
                  <Upload className="h-4 w-4" />
                  <span>Restore Backup (.JSON)</span>
                  <input type="file" accept=".json" className="sr-only" onChange={handleBackupImport} />
                </label>
                <Button variant="danger" onClick={() => setClearConfirmOpen(true)}>
                  Reset Local Database
                </Button>
              </div>

              {conflicts.length > 0 ? (
                <div className="space-y-2.5 rounded-xl border border-[var(--warning-color)]/40 bg-[var(--warning-soft)] p-4">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--warning-color)]">
                    <AlertTriangle className="h-4 w-4" />
                    Sync Conflicts Requiring Decision ({conflicts.length})
                  </p>
                  {conflicts.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-primary)] p-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[var(--text-primary)]">{c.title}</p>
                        <p className="text-[var(--text-secondary)]">
                          Local updated: {new Date(c.localProject.updatedAt).toLocaleString()} vs Cloud updated:{' '}
                          {new Date(c.cloudProject.updatedAt).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={async () => {
                            await resolveProjectConflict(c.id, 'keep-local');
                            setConflicts(await db.syncConflicts.toArray());
                            await loadProjects();
                          }}
                        >
                          Keep Local
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={async () => {
                            await resolveProjectConflict(c.id, 'keep-cloud');
                            setConflicts(await db.syncConflicts.toArray());
                            await loadProjects();
                          }}
                        >
                          Keep Cloud
                        </Button>
                        <Button
                          size="xs"
                          onClick={async () => {
                            await resolveProjectConflict(c.id, 'keep-both');
                            setConflicts(await db.syncConflicts.toArray());
                            await loadProjects();
                          }}
                        >
                          Keep Both
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {section === 'brands' ? (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Brand Defaults</h2>
              <label className="block max-w-md text-xs text-[var(--text-secondary)]">
                Default Brand for New Carousels
                <select
                  value={settings.defaultBrandId || ''}
                  onChange={(e) => void updateSettings({ defaultBrandId: e.target.value || null })}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm"
                >
                  <option value="">None</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}

          {section === 'shortcuts' ? (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Keyboard Shortcuts</h2>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {Object.entries(settings.shortcuts).map(([action, combo]) => (
                  <div
                    key={action}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3.5 py-2.5 text-xs"
                  >
                    <span className="capitalize font-medium text-[var(--text-primary)]">{action}</span>
                    <kbd className="rounded bg-[var(--surface-primary)] border border-[var(--border-color)] px-2 py-0.5 font-mono text-[11px]">
                      {combo.replace('Mod', 'Cmd/Ctrl')}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {section === 'about' ? (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold">About Cozel - Content System Management</h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Cozel - Content System Management — AI-powered local-first content ideation &amp; carousel production workspace built with React, TypeScript, Fabric.js, Dexie IndexedDB, Zod, and optional Supabase cloud sync.
              </p>
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-4 text-xs text-[var(--text-secondary)] space-y-1">
                <p><strong>Architecture:</strong> Local-First IndexedDB + Modular Fabric.js Engine</p>
                <p><strong>AI Modes:</strong> Prompt-Based Mode (Offline-ready) + Secure Edge Proxy (Gemini, OpenAI, Grok)</p>
                <p><strong>Export Formats:</strong> Native-resolution PNG, JPG, multi-page PDF, and ZIP bundles</p>
              </div>
            </div>
          ) : null}

          {section === 'admin' && isAdmin ? (
            <Suspense fallback={null}>
              <AdminPanel onLoggedOut={() => setSection('profile')} />
            </Suspense>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={clearConfirmOpen}
        title="Reset Local Database?"
        description="This clears all locally stored projects, brands, uploaded fonts, and content library items on this browser."
        confirmLabel="Reset Everything"
        destructive
        onCancel={() => setClearConfirmOpen(false)}
        onConfirm={async () => {
          await clearAllLocalData();
          setClearConfirmOpen(false);
          window.location.reload();
        }}
      />
    </div>
  );
}
