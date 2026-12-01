import type { User } from '@supabase/supabase-js';
import { create } from 'zustand';
import { isAdminAuthenticated } from '@/services/admin/adminService';
import { syncProviderKeysWithCloud } from '@/services/ai/byokStorage';
import { localPrefs } from '@/services/storage/localPrefs';
import {
  getCurrentPermanentUser,
  getSupabaseClient,
  isPermanentAuthUser,
  isSupabaseConfigured,
  signInWithGoogle,
  signInWithGoogleIdToken,
  signOutSupabase,
} from '@/services/supabase/client';
import {
  migrateLegacyLocalDataToAccount,
  syncAndPullAllCloudData,
} from '@/services/sync/syncEngine';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useSettingsStore } from '@/stores/useSettingsStore';

export type AuthStatus = 'loading' | 'guest' | 'authenticated';
export type AuthSplashPhase = 'idle' | 'redirecting' | 'authenticating';

export interface AuthUserProfile {
  uid: string;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
}

export interface AuthState {
  status: AuthStatus;
  user: AuthUserProfile | null;
  initialized: boolean;
  syncingCloud: boolean;
  splashPhase: AuthSplashPhase;
  lastCloudSyncAt: string | null;
  authModalOpen: boolean;
  authModalReason: string | null;
  authError: string | null;
  forceGateForTest: boolean;
  isAdminBypass: boolean;

  initAuth: () => Promise<void>;
  openAuthModal: (reason?: string) => void;
  closeAuthModal: () => void;
  loginWithGoogle: (redirectPath?: string) => Promise<boolean>;
  loginWithGoogleIdToken: (idToken: string, rawNonce?: string) => Promise<boolean>;
  syncNow: () => Promise<void>;
  logout: () => Promise<void>;
}

const OAUTH_SPLASH_KEY = 'cozel_oauth_splash_pending';

function markPendingOAuthReturn(): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(OAUTH_SPLASH_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

function clearPendingOAuthReturn(): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(OAUTH_SPLASH_KEY);
  } catch {
    // ignore
  }
}

function hasPendingOAuthReturn(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage?.getItem(OAUTH_SPLASH_KEY);
    if (raw) {
      const ts = Number(raw);
      if (Number.isFinite(ts) && Date.now() - ts < 5 * 60 * 1000) {
        return true;
      }
      clearPendingOAuthReturn();
    }
    const search = window.location?.search || '';
    const hash = window.location?.hash || '';
    return /[?&]code=/.test(search) || /access_token=/.test(hash);
  } catch {
    return false;
  }
}

let authSubscriptionCleanup: (() => void) | null = null;
let lastSyncedUid: string | null = null;

function mapSupabaseUserProfile(user: User): AuthUserProfile {
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const rawName =
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    (user.email ? user.email.split('@')[0] : 'Creator');
  const avatarUrl =
    (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
    (typeof meta.picture === 'string' && meta.picture) ||
    null;

  return {
    uid: user.id,
    email: user.email ?? null,
    displayName: rawName.trim() || 'Creator',
    avatarUrl,
  };
}

/**
 * Returns true whenever the Google login gate should restrict persistence and non-Create routes.
 * Preserves local-first test/offline mode when Supabase is not configured (unless `forceGateForTest` is set),
 * and unlocks the full workspace whenever Administrator Mode is active.
 */
export function isGuestRestricted(
  state: Pick<AuthState, 'status' | 'forceGateForTest'> & { isAdminBypass?: boolean }
): boolean {
  if (state.isAdminBypass || isAdminAuthenticated()) return false;
  const gateActive = isSupabaseConfigured() || Boolean(state.forceGateForTest);
  if (!gateActive) return false;
  return state.status !== 'authenticated';
}

async function hydrateAuthenticatedAccount(
  user: User,
  set: (partial: Partial<AuthState>) => void
): Promise<void> {
  const showSplash = hasPendingOAuthReturn();
  const startedAt = Date.now();
  const profile = mapSupabaseUserProfile(user);
  const ownerWorkspaceId = `sb_${user.id}`;

  localPrefs.setWorkspaceUserId(ownerWorkspaceId);
  localPrefs.setDisplayName(profile.displayName);
  localPrefs.setOnboardingDone(true);

  set({
    status: 'authenticated',
    user: profile,
    initialized: true,
    authModalOpen: false,
    authModalReason: null,
    authError: null,
    syncingCloud: true,
    ...(showSplash ? { splashPhase: 'authenticating' as const } : {}),
  });

  try {
    const client = getSupabaseClient();
    if (client) {
      await client.from('profiles').upsert(
        {
          id: user.id,
          display_name: profile.displayName,
          email: profile.email,
          avatar_url: profile.avatarUrl,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
    }

    await migrateLegacyLocalDataToAccount(ownerWorkspaceId);
    await syncAndPullAllCloudData();

    await Promise.allSettled([
      useSettingsStore.getState().hydrateSettings(),
      useBrandsStore.getState().loadBrands(),
      useProjectsStore.getState().loadProjects(),
    ]);

    if (showSplash && import.meta.env.MODE !== 'test') {
      const elapsed = Date.now() - startedAt;
      if (elapsed < 1100) {
        await new Promise<void>((resolve) => setTimeout(resolve, 1100 - elapsed));
      }
    }

    clearPendingOAuthReturn();
    set({
      syncingCloud: false,
      splashPhase: 'idle',
      lastCloudSyncAt: new Date().toISOString(),
    });
  } catch (err) {
    clearPendingOAuthReturn();
    set({
      syncingCloud: false,
      splashPhase: 'idle',
      authError:
        err instanceof Error ? err.message : 'Gagal menyinkronkan data akun ke cloud.',
    });
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: isSupabaseConfigured() ? 'loading' : 'guest',
  user: null,
  initialized: false,
  syncingCloud: false,
  splashPhase: hasPendingOAuthReturn() ? 'authenticating' : 'idle',
  lastCloudSyncAt: null,
  authModalOpen: false,
  authModalReason: null,
  authError: null,
  forceGateForTest: false,
  isAdminBypass: isAdminAuthenticated(),

  initAuth: async () => {
    if (!isSupabaseConfigured()) {
      clearPendingOAuthReturn();
      set({ status: 'guest', user: null, initialized: true, splashPhase: 'idle' });
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      clearPendingOAuthReturn();
      set({ status: 'guest', user: null, initialized: true, splashPhase: 'idle' });
      return;
    }

    if (!authSubscriptionCleanup) {
      const { data: listener } = client.auth.onAuthStateChange((event, session) => {
        const nextUser = session?.user ?? null;
        if (isPermanentAuthUser(nextUser)) {
          if (lastSyncedUid !== nextUser.id || event === 'SIGNED_IN') {
            lastSyncedUid = nextUser.id;
            void hydrateAuthenticatedAccount(nextUser, set);
          } else {
            clearPendingOAuthReturn();
            set({
              status: 'authenticated',
              user: mapSupabaseUserProfile(nextUser),
              initialized: true,
              authModalOpen: false,
              splashPhase: 'idle',
            });
          }
          return;
        }

        lastSyncedUid = null;
        clearPendingOAuthReturn();
        set({
          status: 'guest',
          user: null,
          initialized: true,
          syncingCloud: false,
          splashPhase: 'idle',
        });
      });

      authSubscriptionCleanup = () => listener.subscription.unsubscribe();
    }

    const existingUser = await getCurrentPermanentUser();
    if (existingUser) {
      if (lastSyncedUid !== existingUser.id) {
        lastSyncedUid = existingUser.id;
        await hydrateAuthenticatedAccount(existingUser, set);
      } else {
        clearPendingOAuthReturn();
        set({
          status: 'authenticated',
          user: mapSupabaseUserProfile(existingUser),
          initialized: true,
          splashPhase: 'idle',
        });
      }
      return;
    }

    lastSyncedUid = null;
    clearPendingOAuthReturn();
    set({
      status: 'guest',
      user: null,
      initialized: true,
      syncingCloud: false,
      splashPhase: 'idle',
    });
  },

  openAuthModal: (reason) =>
    set({
      authModalOpen: true,
      authModalReason: reason || null,
      authError: null,
    }),

  closeAuthModal: () =>
    set({
      authModalOpen: false,
      authModalReason: null,
      authError: null,
    }),

  loginWithGoogle: async (redirectPath) => {
    markPendingOAuthReturn();
    set({
      authError: null,
      authModalOpen: false,
      splashPhase: 'redirecting',
    });

    if (import.meta.env.MODE !== 'test') {
      await new Promise<void>((resolve) => setTimeout(resolve, 260));
    }

    const targetPath =
      redirectPath ||
      (typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : '/');

    const res = await signInWithGoogle(targetPath);
    if (!res.ok) {
      clearPendingOAuthReturn();
      set({
        splashPhase: 'idle',
        authModalOpen: true,
        authError:
          res.error || 'Gagal memulai login Google. Pastikan provider Google aktif di Supabase.',
      });
      return false;
    }
    return true;
  },

  loginWithGoogleIdToken: async (idToken, rawNonce) => {
    markPendingOAuthReturn();
    set({
      authError: null,
      authModalOpen: false,
      splashPhase: 'authenticating',
    });

    const res = await signInWithGoogleIdToken(idToken, rawNonce);
    if (!res.ok || !res.user) {
      clearPendingOAuthReturn();
      set({
        splashPhase: 'idle',
        authModalOpen: true,
        authError:
          res.error || 'Gagal masuk dengan Google. Pastikan Google Client ID terdaftar di Supabase.',
      });
      return false;
    }

    lastSyncedUid = res.user.id;
    await hydrateAuthenticatedAccount(res.user, set);
    return true;
  },

  syncNow: async () => {
    if (get().status !== 'authenticated') return;
    set({ syncingCloud: true, authError: null });
    try {
      await syncAndPullAllCloudData();
      await Promise.allSettled([
        useBrandsStore.getState().loadBrands(),
        useProjectsStore.getState().loadProjects(),
        syncProviderKeysWithCloud(),
      ]);
      set({
        syncingCloud: false,
        lastCloudSyncAt: new Date().toISOString(),
      });
    } catch (err) {
      set({
        syncingCloud: false,
        authError: err instanceof Error ? err.message : 'Gagal sinkronisasi cloud.',
      });
    }
  },

  logout: async () => {
    lastSyncedUid = null;
    clearPendingOAuthReturn();
    await signOutSupabase();
    localPrefs.setWorkspaceUserId('');
    localPrefs.setLastProjectId('');
    set({
      status: 'guest',
      user: null,
      syncingCloud: false,
      splashPhase: 'idle',
      authModalOpen: false,
      authModalReason: null,
      authError: null,
    });
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('carousel:admin-updated', () => {
    useAuthStore.setState({ isAdminBypass: isAdminAuthenticated() });
  });
}
