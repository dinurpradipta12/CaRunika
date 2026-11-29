export type AppThemeId = 'light' | 'dark' | 'soft-white' | 'pastel-white' | 'pastel-purple' | 'custom';

export interface CustomThemeTokens {
  appBackground: string;
  surfacePrimary: string;
  surfaceSecondary: string;
  textPrimary: string;
  textSecondary: string;
  borderColor: string;
  accentColor: string;
  inputBackground: string;
  sidebarBackground: string;
}

export type AIProviderId =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'grok'
  | 'deepseek'
  | 'groq'
  | 'openrouter'
  | 'mistral'
  | 'prompt-only';

export type AIMode = 'api' | 'prompt';

export interface KeyboardShortcutMap {
  undo: string;
  redo: string;
  copy: string;
  paste: string;
  duplicate: string;
  delete: string;
  save: string;
}

export interface UserOnboardingProfile {
  nickname: string;
  jobRole: string;
  goals: string[];
}

export interface AppSettings {
  displayName: string;
  onboardingCompleted: boolean;
  hideWelcomeModal: boolean;
  assistantIntroCompleted?: boolean;
  userProfile?: UserOnboardingProfile;
  themeId: AppThemeId;
  customTheme: CustomThemeTokens;
  typography: {
    defaultHeadingFont: string;
    defaultBodyFont: string;
    defaultFont: string;
    defaultScaleRatio: number;
  };
  ai: {
    mode: AIMode;
    defaultProvider: AIProviderId;
    models: Record<Exclude<AIProviderId, 'prompt-only'>, string>;
    defaultTone: string;
    defaultLanguage: 'id' | 'en';
  };
  exportDefaults: {
    format: 'png' | 'jpg' | 'pdf' | 'zip' | 'pptx';
    aspectRatio: '4:5' | '1:1' | '9:16';
    jpgQuality: number;
    includeProjectJsonInZip: boolean;
  };
  sync: {
    autoSyncEnabled: boolean;
    lastSyncedAt: string | null;
  };
  defaultBrandId: string | null;
  shortcuts: KeyboardShortcutMap;
}
