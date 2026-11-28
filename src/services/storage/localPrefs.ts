import type { AppThemeId, CustomThemeTokens } from '@/types/settings';

const KEYS = {
  ONBOARDING_DONE: 'cs_onboarding_done',
  DISPLAY_NAME: 'cs_display_name',
  WORKSPACE_USER_ID: 'cs_workspace_user_id',
  THEME_ID: 'cs_theme_id',
  CUSTOM_THEME: 'cs_custom_theme',
  LAST_PROJECT_ID: 'cs_last_project_id',
} as const;

export function buildWorkspaceUserId(displayName: string): string {
  const slug =
    displayName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 20) || 'creator';

  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let suffix = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(6);
    crypto.getRandomValues(buf);
    for (let i = 0; i < 6; i++) {
      suffix += chars[buf[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `usr_${slug}_${suffix}`;
}

export const localPrefs = {
  getOnboardingDone(): boolean {
    try {
      return localStorage.getItem(KEYS.ONBOARDING_DONE) === 'true';
    } catch {
      return false;
    }
  },
  setOnboardingDone(done: boolean): void {
    try {
      localStorage.setItem(KEYS.ONBOARDING_DONE, String(done));
    } catch {
      // ignore storage availability issues
    }
  },
  getDisplayName(): string {
    try {
      return localStorage.getItem(KEYS.DISPLAY_NAME) || '';
    } catch {
      return '';
    }
  },
  setDisplayName(name: string): void {
    try {
      localStorage.setItem(KEYS.DISPLAY_NAME, name);
    } catch {
      // ignore
    }
  },
  getWorkspaceUserId(): string {
    try {
      return localStorage.getItem(KEYS.WORKSPACE_USER_ID) || '';
    } catch {
      return '';
    }
  },
  setWorkspaceUserId(id: string): void {
    try {
      if (id.trim()) {
        localStorage.setItem(KEYS.WORKSPACE_USER_ID, id.trim());
      } else {
        localStorage.removeItem(KEYS.WORKSPACE_USER_ID);
      }
    } catch {
      // ignore
    }
  },
  ensureWorkspaceUserId(displayName?: string): string {
    const existing = this.getWorkspaceUserId();
    if (existing) return existing;
    const generated = buildWorkspaceUserId(displayName || this.getDisplayName() || 'creator');
    this.setWorkspaceUserId(generated);
    return generated;
  },
  getThemeId(): AppThemeId {
    try {
      const val = localStorage.getItem(KEYS.THEME_ID) as AppThemeId | null;
      return val || 'soft-white';
    } catch {
      return 'soft-white';
    }
  },
  setThemeId(themeId: AppThemeId): void {
    try {
      localStorage.setItem(KEYS.THEME_ID, themeId);
    } catch {
      // ignore
    }
  },
  getCustomTheme(): CustomThemeTokens | null {
    try {
      const raw = localStorage.getItem(KEYS.CUSTOM_THEME);
      return raw ? (JSON.parse(raw) as CustomThemeTokens) : null;
    } catch {
      return null;
    }
  },
  setCustomTheme(tokens: CustomThemeTokens): void {
    try {
      localStorage.setItem(KEYS.CUSTOM_THEME, JSON.stringify(tokens));
    } catch {
      // ignore
    }
  },
  getLastProjectId(): string | null {
    try {
      return localStorage.getItem(KEYS.LAST_PROJECT_ID);
    } catch {
      return null;
    }
  },
  setLastProjectId(projectId: string | null): void {
    try {
      if (projectId) {
        localStorage.setItem(KEYS.LAST_PROJECT_ID, projectId);
      } else {
        localStorage.removeItem(KEYS.LAST_PROJECT_ID);
      }
    } catch {
      // ignore
    }
  },
};
