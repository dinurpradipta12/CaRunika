import { create } from 'zustand';
import { DEFAULT_SHORTCUTS } from '@/constants/fonts';
import { DEFAULT_CUSTOM_THEME } from '@/constants/themes';
import { DEFAULT_GEMINI_MODEL, normalizeGeminiModelId } from '@/services/ai/byokStorage';
import { db } from '@/services/storage/db';
import { localPrefs } from '@/services/storage/localPrefs';
import { hydrateAgentSkillsFromCloud } from '@/services/ai/agentSkills';
import { ensureAnonymousSession, getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';
import type { AppSettings, AppThemeId, CustomThemeTokens } from '@/types/settings';
import { isDarkColor } from '@/utils/color';

const CUSTOM_CSS_VARS: (keyof CustomThemeTokens)[] = [
  'appBackground',
  'surfacePrimary',
  'surfaceSecondary',
  'textPrimary',
  'textSecondary',
  'borderColor',
  'accentColor',
  'inputBackground',
  'sidebarBackground',
];

const VAR_NAME_MAP: Record<keyof CustomThemeTokens, string> = {
  appBackground: '--app-background',
  surfacePrimary: '--surface-primary',
  surfaceSecondary: '--surface-secondary',
  textPrimary: '--text-primary',
  textSecondary: '--text-secondary',
  borderColor: '--border-color',
  accentColor: '--accent-color',
  inputBackground: '--input-background',
  sidebarBackground: '--sidebar-background',
};

export function applyThemeToDocument(themeId: AppThemeId, customTheme: CustomThemeTokens): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', themeId);

  if (themeId === 'custom') {
    const dark = isDarkColor(customTheme.appBackground);
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
    for (const key of CUSTOM_CSS_VARS) {
      root.style.setProperty(VAR_NAME_MAP[key], customTheme[key]);
    }
    root.style.setProperty('--surface-elevated', customTheme.surfaceSecondary);
    root.style.setProperty('--text-muted', customTheme.textSecondary);
    root.style.setProperty('--accent-hover', customTheme.accentColor);
    root.style.setProperty('--accent-foreground', isDarkColor(customTheme.accentColor) ? '#FFFFFF' : '#111827');
    root.style.setProperty('--accent-soft', `${customTheme.accentColor}22`);
    root.style.setProperty('--canvas-stage-bg', customTheme.appBackground);
    root.style.setProperty('--canvas-dot-color', customTheme.borderColor);
  } else {
    for (const key of CUSTOM_CSS_VARS) {
      root.style.removeProperty(VAR_NAME_MAP[key]);
    }
    [
      '--surface-elevated',
      '--text-muted',
      '--accent-hover',
      '--accent-foreground',
      '--accent-soft',
      '--canvas-stage-bg',
      '--canvas-dot-color',
    ].forEach((prop) => root.style.removeProperty(prop));

    const dark = themeId === 'dark';
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
  }
}

export function createDefaultSettings(): AppSettings {
  const displayName = localPrefs.getDisplayName();
  const onboardingCompleted = localPrefs.getOnboardingDone();
  const themeId = localPrefs.getThemeId();
  const customTheme = localPrefs.getCustomTheme() || DEFAULT_CUSTOM_THEME;

  return {
    displayName,
    onboardingCompleted,
    hideWelcomeModal: onboardingCompleted,
    assistantIntroCompleted: false,
    userProfile: {
      nickname: displayName,
      jobRole: '',
      goals: [],
    },
    themeId,
    customTheme,
    typography: {
      defaultHeadingFont: 'Playfair Display',
      defaultBodyFont: 'Plus Jakarta Sans',
      defaultFont: 'Plus Jakarta Sans',
      defaultScaleRatio: 1.25,
    },
    ai: {
      mode: 'prompt',
      defaultProvider: 'gemini',
      models: {
        gemini: DEFAULT_GEMINI_MODEL,
        openai: 'gpt-4.1-mini',
        anthropic: 'claude-sonnet-4-20250514',
        grok: 'grok-3-mini',
        deepseek: 'deepseek-chat',
        groq: 'llama-3.3-70b-versatile',
        openrouter: 'openai/gpt-4.1-mini',
        mistral: 'mistral-large-latest',
      },
      defaultTone: 'Editorial, crisp, and actionable',
      defaultLanguage: 'id',
    },
    exportDefaults: {
      format: 'png',
      aspectRatio: '4:5',
      jpgQuality: 92,
      includeProjectJsonInZip: true,
    },
    sync: {
      autoSyncEnabled: true,
      lastSyncedAt: null,
    },
    defaultBrandId: 'brand-arune-editorial',
    shortcuts: DEFAULT_SHORTCUTS,
  };
}

interface SettingsState {
  settings: AppSettings;
  hydrated: boolean;
  hydrateSettings: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  completeOnboarding: (name: string, hideFuture: boolean) => Promise<void>;
  completeAssistantIntro: (profile: {
    nickname: string;
    jobRole: string;
    goals: string[];
  }) => Promise<void>;
  setTheme: (themeId: AppThemeId) => Promise<void>;
  updateCustomTheme: (patch: Partial<CustomThemeTokens>) => Promise<void>;
}

function getScopedSettingsKey(workspaceKey: string): string {
  return `app_settings:${workspaceKey}`;
}

async function syncProfileToSupabase(settings: AppSettings, workspaceKey: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const client = getSupabaseClient();
    const { user } = await ensureAnonymousSession();
    if (!client || !user) return;
    await client.from('profiles').upsert(
      {
        id: user.id,
        display_name: settings.displayName || 'Creator',
        workspace_key: workspaceKey,
        preferences: settings,
        job_role: settings.userProfile?.jobRole || '',
        usage_goals: settings.userProfile?.goals || [],
        assistant_intro_completed: Boolean(settings.assistantIntroCompleted),
      },
      { onConflict: 'id' }
    );
  } catch {
    // Profile cloud sync is optional until migration 005 runs
  }
}

async function persistSettings(settings: AppSettings, workspaceKey?: string): Promise<void> {
  const activeKey = workspaceKey || localPrefs.ensureWorkspaceUserId(settings.displayName);
  localPrefs.setDisplayName(settings.displayName);
  localPrefs.setOnboardingDone(settings.onboardingCompleted);
  localPrefs.setThemeId(settings.themeId);
  localPrefs.setCustomTheme(settings.customTheme);
  try {
    await db.preferences.put({ key: getScopedSettingsKey(activeKey), value: settings });
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn('Could not persist settings to IndexedDB:', err);
    }
  }
  void syncProfileToSupabase(settings, activeKey);
}

function mergeHydratedSettings(raw: Partial<AppSettings>): AppSettings {
  const base = createDefaultSettings();
  const rawProfile = raw.userProfile;
  return {
    ...base,
    ...raw,
    assistantIntroCompleted: Boolean(raw.assistantIntroCompleted),
    userProfile: {
      nickname: rawProfile?.nickname || raw.displayName || base.displayName || '',
      jobRole: rawProfile?.jobRole || '',
      goals: Array.isArray(rawProfile?.goals) ? rawProfile.goals : [],
    },
    typography: {
      ...base.typography,
      ...(raw.typography || {}),
    },
    ai: {
      ...base.ai,
      ...(raw.ai || {}),
      models: {
        ...base.ai.models,
        ...(raw.ai?.models || {}),
        gemini: normalizeGeminiModelId(raw.ai?.models?.gemini),
      },
    },
    exportDefaults: {
      ...base.exportDefaults,
      ...(raw.exportDefaults || {}),
    },
    sync: {
      ...base.sync,
      ...(raw.sync || {}),
    },
    shortcuts: {
      ...DEFAULT_SHORTCUTS,
      ...(raw.shortcuts || {}),
    },
  };
}

export const useSettingsStore = create<SettingsState>((set, get) => {
  const initial = createDefaultSettings();
  applyThemeToDocument(initial.themeId, initial.customTheme);

  return {
    settings: initial,
    hydrated: false,

    hydrateSettings: async () => {
      try {
        const activeKey = localPrefs.getWorkspaceUserId();
        let record = activeKey
          ? await db.preferences.get(getScopedSettingsKey(activeKey))
          : undefined;

        if (!record && !activeKey) {
          record = await db.preferences.get('app_settings');
        }

        if (record && record.value && typeof record.value === 'object') {
          const merged = mergeHydratedSettings(record.value as Partial<AppSettings>);
          applyThemeToDocument(merged.themeId, merged.customTheme);
          set({ settings: merged, hydrated: true });
          return;
        }

        if (isSupabaseConfigured()) {
          const client = getSupabaseClient();
          const { user } = await ensureAnonymousSession();
          if (client && user) {
            const { data } = await client
              .from('profiles')
              .select(
                'display_name, workspace_key, preferences, job_role, usage_goals, assistant_intro_completed'
              )
              .eq('id', user.id)
              .maybeSingle();

            if (data) {
              const cloudKey =
                typeof data.workspace_key === 'string' && data.workspace_key.trim()
                  ? data.workspace_key.trim()
                  : localPrefs.ensureWorkspaceUserId(String(data.display_name || 'Creator'));
              localPrefs.setWorkspaceUserId(cloudKey);
              const prefs =
                data.preferences && typeof data.preferences === 'object'
                  ? (data.preferences as Partial<AppSettings>)
                  : {};
              const resolvedName =
                typeof data.display_name === 'string' && data.display_name
                  ? data.display_name
                  : prefs.displayName || '';
              const merged = mergeHydratedSettings({
                ...prefs,
                displayName: resolvedName,
                assistantIntroCompleted:
                  typeof data.assistant_intro_completed === 'boolean'
                    ? data.assistant_intro_completed
                    : prefs.assistantIntroCompleted,
                userProfile: {
                  nickname: prefs.userProfile?.nickname || resolvedName,
                  jobRole:
                    typeof data.job_role === 'string' && data.job_role
                      ? data.job_role
                      : prefs.userProfile?.jobRole || '',
                  goals: Array.isArray(data.usage_goals)
                    ? (data.usage_goals as string[])
                    : prefs.userProfile?.goals || [],
                },
              });
              applyThemeToDocument(merged.themeId, merged.customTheme);
              set({ settings: merged, hydrated: true });
              await db.preferences.put({ key: getScopedSettingsKey(cloudKey), value: merged });
              void hydrateAgentSkillsFromCloud();
              return;
            }
          }
        }
      } catch (err) {
        if (import.meta.env.DEV) {
          console.warn('Settings hydration fallback:', err);
        }
      }
      set({ hydrated: true });
      void hydrateAgentSkillsFromCloud();
    },

    updateSettings: async (patch) => {
      const next: AppSettings = {
        ...get().settings,
        ...patch,
      };
      applyThemeToDocument(next.themeId, next.customTheme);
      set({ settings: next });
      await persistSettings(next);
    },

    completeOnboarding: async (name, hideFuture) => {
      const cleanName = name.trim() || 'Creator';
      const workspaceKey = localPrefs.ensureWorkspaceUserId(cleanName);
      const prevProfile = get().settings.userProfile;
      const next: AppSettings = {
        ...get().settings,
        displayName: cleanName,
        onboardingCompleted: true,
        hideWelcomeModal: hideFuture,
        userProfile: {
          nickname: cleanName,
          jobRole: prevProfile?.jobRole || '',
          goals: prevProfile?.goals || [],
        },
      };
      set({ settings: next });
      await persistSettings(next, workspaceKey);
    },

    completeAssistantIntro: async (profile) => {
      const cleanName = profile.nickname.trim() || get().settings.displayName || 'Creator';
      const workspaceKey = localPrefs.ensureWorkspaceUserId(cleanName);
      const next: AppSettings = {
        ...get().settings,
        displayName: cleanName,
        onboardingCompleted: true,
        hideWelcomeModal: true,
        assistantIntroCompleted: true,
        userProfile: {
          nickname: cleanName,
          jobRole: profile.jobRole.trim(),
          goals: profile.goals.map((g) => g.trim()).filter(Boolean),
        },
      };
      set({ settings: next });
      await persistSettings(next, workspaceKey);
    },

    setTheme: async (themeId) => {
      const next: AppSettings = {
        ...get().settings,
        themeId,
      };
      applyThemeToDocument(next.themeId, next.customTheme);
      set({ settings: next });
      await persistSettings(next);
    },

    updateCustomTheme: async (patch) => {
      const nextCustom = {
        ...get().settings.customTheme,
        ...patch,
      };
      const next: AppSettings = {
        ...get().settings,
        themeId: 'custom',
        customTheme: nextCustom,
      };
      applyThemeToDocument('custom', nextCustom);
      set({ settings: next });
      await persistSettings(next);
    },
  };
});
