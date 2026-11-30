import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

const RUNTIME_SUPABASE_STORAGE_KEY = 'carousel_studio_supabase_config_v1';

interface RuntimeSupabaseConfig {
  url: string;
  anonKey: string;
}

function readEnvSupabaseConfig(): RuntimeSupabaseConfig {
  if (import.meta.env.MODE === 'test') {
    return { url: '', anonKey: '' };
  }
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';
  return { url, anonKey };
}

function readRuntimeStorageConfig(): RuntimeSupabaseConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { url: '', anonKey: '' };
  }
  try {
    const raw = window.localStorage.getItem(RUNTIME_SUPABASE_STORAGE_KEY);
    if (!raw) return { url: '', anonKey: '' };
    const parsed = JSON.parse(raw) as Partial<RuntimeSupabaseConfig>;
    return {
      url: typeof parsed.url === 'string' ? parsed.url.trim() : '',
      anonKey: typeof parsed.anonKey === 'string' ? parsed.anonKey.trim() : '',
    };
  } catch {
    return { url: '', anonKey: '' };
  }
}

/** Resolve Supabase credentials from runtime storage first, then Vite env (disabled in test mode). */
export function getEffectiveSupabaseConfig(): {
  url: string;
  anonKey: string;
  source: 'runtime' | 'env' | 'none';
} {
  const runtime = readRuntimeStorageConfig();
  if (runtime.url && runtime.anonKey) {
    return { url: runtime.url, anonKey: runtime.anonKey, source: 'runtime' };
  }
  const env = readEnvSupabaseConfig();
  if (env.url && env.anonKey) {
    return { url: env.url, anonKey: env.anonKey, source: 'env' };
  }
  return { url: '', anonKey: '', source: 'none' };
}

let clientInstance: SupabaseClient | null = null;
let clientConfigKey = '';
let cachedUser: User | null = null;

/** Persist or clear runtime Supabase credentials in localStorage and reset cached client. */
export function setRuntimeSupabaseConfig(url: string, anonKey: string): void {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const cleanKey = anonKey.trim();
  if (typeof window !== 'undefined' && window.localStorage) {
    if (cleanUrl && cleanKey) {
      window.localStorage.setItem(
        RUNTIME_SUPABASE_STORAGE_KEY,
        JSON.stringify({ url: cleanUrl, anonKey: cleanKey })
      );
    } else {
      window.localStorage.removeItem(RUNTIME_SUPABASE_STORAGE_KEY);
    }
  }
  clientInstance = null;
  clientConfigKey = '';
  cachedUser = null;
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getEffectiveSupabaseConfig();
  return Boolean(
    url &&
      anonKey &&
      url.startsWith('http') &&
      !url.includes('your-project') &&
      !anonKey.includes('your-anon-key')
  );
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  const { url, anonKey } = getEffectiveSupabaseConfig();
  const nextKey = `${url}::${anonKey}`;
  if (!clientInstance || clientConfigKey !== nextKey) {
    clientConfigKey = nextKey;
    clientInstance = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return clientInstance;
}

/**
 * Returns true only when the Supabase auth user is a permanent logged-in account
 * (such as Google OAuth) and NOT an anonymous guest session.
 */
export function isPermanentAuthUser(user: User | null | undefined): user is User {
  return Boolean(user && !user.is_anonymous);
}

/**
 * Returns the currently signed-in permanent Supabase user without creating an anonymous session.
 */
export async function getCurrentPermanentUser(): Promise<User | null> {
  const client = getSupabaseClient();
  if (!client) {
    cachedUser = null;
    return null;
  }

  try {
    const { data: sessionData } = await client.auth.getSession();
    const user = sessionData.session?.user ?? null;
    if (isPermanentAuthUser(user)) {
      cachedUser = user;
      return user;
    }
    cachedUser = null;
    return null;
  } catch {
    cachedUser = null;
    return null;
  }
}

/**
 * Initiates Google OAuth login via Supabase Auth.
 */
export async function signInWithGoogle(redirectPath?: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Supabase belum dikonfigurasi pada deployment ini.' };
  }

  const normalizedPath =
    redirectPath && redirectPath.startsWith('/') ? redirectPath : '/';
  const redirectTo =
    typeof window !== 'undefined'
      ? `${window.location.origin}${normalizedPath}`
      : undefined;

  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      queryParams: {
        access_type: 'offline',
        prompt: 'select_account',
      },
    },
  });

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

/**
 * Exchanges a Google Identity Services ID token directly on the app domain via Supabase
 * `signInWithIdToken`, keeping the Google chooser branded to this origin instead of `supabase.co`.
 */
export async function signInWithGoogleIdToken(
  idToken: string,
  rawNonce?: string
): Promise<{
  ok: boolean;
  user: User | null;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, user: null, error: 'Supabase belum dikonfigurasi pada deployment ini.' };
  }

  const { data, error } = await client.auth.signInWithIdToken({
    provider: 'google',
    token: idToken,
    ...(rawNonce ? { nonce: rawNonce } : {}),
  });

  if (error || !data.user) {
    return {
      ok: false,
      user: null,
      error: error?.message || 'Autentikasi Google ID token gagal.',
    };
  }

  if (isPermanentAuthUser(data.user)) {
    cachedUser = data.user;
  }
  return { ok: true, user: data.user };
}

/**
 * Signs out the active Supabase session and clears the cached auth user.
 */
export async function signOutSupabase(): Promise<void> {
  cachedUser = null;
  const client = getSupabaseClient();
  if (!client) return;
  await client.auth.signOut();
}

/**
 * Compatibility helper used across cloud-sync services: returns only a verified
 * permanent Google/authenticated session and never silently creates anonymous cloud users.
 */
export async function ensureAnonymousSession(): Promise<{
  user: User | null;
  error?: string;
}> {
  if (!isSupabaseConfigured()) {
    return { user: null };
  }

  const permanentUser = await getCurrentPermanentUser();
  if (!permanentUser) {
    return { user: null, error: 'Silakan masuk dengan Google terlebih dahulu.' };
  }
  return { user: permanentUser };
}

export function getCachedSupabaseUser(): User | null {
  return cachedUser;
}

export interface SupabaseConnectionTestResult {
  ok: boolean;
  message: string;
  anonymousDisabled?: boolean;
  schemaMissing?: boolean;
}

/** Verify runtime/env Supabase credentials, Google auth session, and projects table readiness. */
export async function testSupabaseConnection(): Promise<SupabaseConnectionTestResult> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: 'URL Supabase atau Anon Key belum valid.',
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, message: 'Client Supabase gagal diinisialisasi.' };
  }

  const { error: tableError } = await client
    .from('projects')
    .select('id', { count: 'exact', head: true });

  if (tableError) {
    const schemaMissing =
      /relation .*projects.* does not exist|could not find the table/i.test(tableError.message);
    return {
      ok: schemaMissing,
      schemaMissing,
      message: schemaMissing
        ? 'Terhubung ke Supabase, tapi tabel `projects` belum ada. Jalankan SQL `supabase/migrations/001_initial_schema.sql`.'
        : `Tabel projects bermasalah: ${tableError.message}`,
    };
  }

  const user = await getCurrentPermanentUser();
  if (!user) {
    return {
      ok: true,
      message: 'Supabase & tabel projects siap. Masuk dengan Google untuk mulai sinkronisasi cloud.',
    };
  }

  return {
    ok: true,
    message: `Terhubung sebagai ${user.email || user.id} & tabel projects siap sync.`,
  };
}
