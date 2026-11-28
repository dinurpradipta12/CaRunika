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
        detectSessionInUrl: false,
      },
    });
  }
  return clientInstance;
}

/**
 * Silent Anonymous Authentication:
 * Automatically establishes an anonymous owner identity in the background when Supabase is configured,
 * requiring zero manual login UI. Note: anonymous identity is tied to the browser session storage and
 * cannot automatically restore across devices without exporting a local backup or linking an identity later.
 */
export async function ensureAnonymousSession(): Promise<{
  user: User | null;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { user: null };
  }

  try {
    const { data: sessionData } = await client.auth.getSession();
    if (sessionData.session?.user) {
      cachedUser = sessionData.session.user;
      return { user: cachedUser };
    }

    const { data, error } = await client.auth.signInAnonymously();
    if (error) {
      return { user: null, error: error.message };
    }
    cachedUser = data.user ?? null;
    return { user: cachedUser };
  } catch (err) {
    return {
      user: null,
      error: err instanceof Error ? err.message : 'Anonymous authentication failed',
    };
  }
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

/** Verify runtime/env Supabase credentials, anonymous auth session, and projects table readiness. */
export async function testSupabaseConnection(): Promise<SupabaseConnectionTestResult> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: 'URL Supabase atau Anon Key belum valid.',
    };
  }

  const session = await ensureAnonymousSession();
  if (session.error || !session.user) {
    const rawError = session.error || 'Gagal membuat sesi anonim Supabase.';
    const anonymousDisabled = /anonymous/i.test(rawError) && /disabled/i.test(rawError);
    return {
      ok: false,
      anonymousDisabled,
      message: anonymousDisabled
        ? 'Anonymous Sign-Ins belum aktif di Supabase Dashboard (Authentication -> Providers -> Anonymous).'
        : `Auth Supabase gagal: ${rawError}`,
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
        ? 'Auth terhubung, tapi tabel `projects` belum ada. Jalankan SQL `supabase/migrations/001_initial_schema.sql`.'
        : `Tabel projects bermasalah: ${tableError.message}`,
    };
  }

  return {
    ok: true,
    message: 'Terhubung ke Supabase & tabel projects siap sync.',
  };
}
