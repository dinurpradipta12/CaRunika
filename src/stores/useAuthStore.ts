import type { User } from '@supabase/supabase-js';
import { create } from 'zustand';
import { localPrefs } from '@/services/storage/localPrefs';
import {
  getCurrentPermanentUser,
  getSupabaseClient,
  isPermanentAuthUser,
  isSupabaseConfigured,
  signInWithGoogle,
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
  lastCloudSyncAt: string | null;
  authModalOpen: boolean;
  authModalReason: string | null;
  authError: string | null;
  forceGateForTest: boolean;

  initAuth: () => Promise<void>;
  openAuthModal: (reason?: string) => void;
  closeAuthModal: () => void;
  loginWithGoogle: (redirectPath?: string) => Promise<boolean>;
  syncNow: () => Promise<void>;
  logout: () => Promise<void>;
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
 * Preserves local-first test/offline mode when Supabase is not configured (unless `forceGateForTest` is set).
 */
export function isGuestRestricted(
  state: Pick<AuthState, 'status' | 'forceGateForTest'>
): boolean {
  const gateActive = isSupabaseConfigured() || Boolean(state.forceGateForTest);
  if (!gateActive) return false;
  return state.status !== 'authenticated';
}

async function hydrateAuthenticatedAccount(
  user: User,
  set: (partial: Partial<AuthState>) => void
): Promise<void> {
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

    set({
      syncingCloud: false,
      lastCloudSyncAt: new Date().toISOString(),
    });
  } catch (err) {
    set({
      syncingCloud: false,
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
  lastCloudSyncAt: null,
  authModalOpen: false,
  authModalReason: null,
  authError: null,
  forceGateForTest: false,

  initAuth: async () => {
    if (!isSupabaseConfigured()) {
      set({ status: 'guest', user: null, initialized: true });
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      set({ status: 'guest', user: null, initialized: true });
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
            set({
              status: 'authenticated',
              user: mapSupabaseUserProfile(nextUser),
              initialized: true,
              authModalOpen: false,
            });
          }
          return;
        }

        lastSyncedUid = null;
        set({
          status: 'guest',
          user: null,
          initialized: true,
          syncingCloud: false,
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
        set({
          status: 'authenticated',
          user: mapSupabaseUserProfile(existingUser),
          initialized: true,
        });
      }
      return;
    }

    lastSyncedUid = null;
    set({
      status: 'guest',
      user: null,
      initialized: true,
      syncingCloud: false,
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
    set({ authError: null });
    const targetPath =
      redirectPath ||
      (typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : '/');

    const res = await signInWithGoogle(targetPath);
    if (!res.ok) {
      set({
        authError:
          res.error || 'Gagal memulai login Google. Pastikan provider Google aktif di Supabase.',
      });
      return false;
    }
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
    await signOutSupabase();
    localPrefs.setWorkspaceUserId('');
    localPrefs.setLastProjectId('');
    set({
      status: 'guest',
      user: null,
      syncingCloud: false,
      authModalOpen: false,
      authModalReason: null,
      authError: null,
    });
  },
}));
