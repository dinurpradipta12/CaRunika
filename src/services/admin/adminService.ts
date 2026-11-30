import { listConnectedProviderRecords } from '@/services/ai/byokStorage';
import { db } from '@/services/storage/db';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';
import { createId } from '@/utils/id';

const ADMIN_USER_HASH = '58b83350f120644c';
const ADMIN_PASS_HASH = '4c1614dc076681f8';

// Opaque sessionStorage key (no plaintext admin identifiers or persistent localStorage)
const ADMIN_SESSION_STORAGE_KEY = '__cz_s_v2';
const LEGACY_ADMIN_SESSION_KEY = 'cozel_admin_session_v1';
const ADMIN_SESSION_TTL_MS = 4 * 60 * 60 * 1000;

const EARLY_ACCESS_CONFIG_KEY = 'cozel_early_access_config_v1';
const EARLY_ACCESS_GRANT_KEY = 'cozel_early_access_grant_v1';

const REVOKED_EARLY_ACCESS_CODES = new Set(['COZEL-BKV4A2']);

export function isRevokedEarlyAccessCode(code: string): boolean {
  return REVOKED_EARLY_ACCESS_CODES.has(code.trim().toUpperCase());
}

interface StoredAdminSessionPayload {
  t: string;
  exp: number;
  sig: string;
  srv?: boolean;
}

export interface AdminSession {
  token: string;
  expiresAt: number;
  serverVerified: boolean;
}

export interface EarlyAccessLink {
  id: string;
  code: string;
  label: string;
  active: boolean;
  createdAt: string;
  expiresAt?: string | null;
  maxUses?: number | null;
  uses: number;
  lastUsedAt?: string | null;
}

export interface EarlyAccessConfig {
  gateEnabled: boolean;
  headline: string;
  message: string;
  links: EarlyAccessLink[];
  updatedAt: string;
}

export interface EarlyAccessGrant {
  code: string;
  label: string;
  grantedAt: string;
}

export interface EarlyAccessCloudSyncState {
  status: 'synced' | 'local-only' | 'error';
  message?: string;
  syncedAt?: string;
}

let lastEaSyncState: EarlyAccessCloudSyncState = { status: 'local-only' };

export function getEarlyAccessCloudSyncState(): EarlyAccessCloudSyncState {
  return lastEaSyncState;
}

function setEarlyAccessCloudSyncState(next: EarlyAccessCloudSyncState): void {
  lastEaSyncState = next;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('carousel:early-access-sync-status', { detail: next }));
  }
}

export interface AdminUsageStats {
  totalProjects: number;
  activeProjects: number;
  archivedProjects: number;
  totalSlides: number;
  activeChatSessions24h: number;
  totalChatMessages: number;
  uploadedFonts: number;
  storedAssets: number;
  exportCount: number;
  connectedProvidersCount: number;
  totalSessionTokens: number;
  providerBreakdowns: Array<{
    id: string;
    name: string;
    tokensUsed: number;
    remainingTokens?: number;
    remainingCreditsUsd?: number;
  }>;
  supabaseConnected: boolean;
  collectedAt: string;
}

function hashCredentialPart(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function computeSessionSignature(token: string, exp: number, serverVerified: boolean): string {
  return hashCredentialPart(
    `${token}|${exp}|${serverVerified ? '1' : '0'}|${ADMIN_USER_HASH}:${ADMIN_PASS_HASH}`
  );
}

function generateOpaqueToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return createId('sess') + Date.now().toString(36);
}

function isMissingRpcError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const msg = String(error.message || '');
  return (
    error.code === 'PGRST202' ||
    /could not find the function .* in the schema cache/i.test(msg)
  );
}

function clearLegacyAdminKeys(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(LEGACY_ADMIN_SESSION_KEY);
  } catch {
    // Ignore storage access errors
  }
}

function persistAdminSession(token: string, expiresAt: number, serverVerified: boolean): void {
  const payload: StoredAdminSessionPayload = {
    t: token,
    exp: expiresAt,
    sig: computeSessionSignature(token, expiresAt, serverVerified),
    srv: serverVerified,
  };
  clearLegacyAdminKeys();
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(ADMIN_SESSION_STORAGE_KEY, JSON.stringify(payload));
      window.dispatchEvent(new CustomEvent('carousel:admin-updated', { detail: { active: true } }));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function verifyAdminCredentials(username: string, password: string): boolean {
  const cleanUser = username.trim().toLowerCase();
  const cleanPass = password.trim();
  if (!cleanUser || !cleanPass) return false;
  return (
    hashCredentialPart(cleanUser) === ADMIN_USER_HASH &&
    hashCredentialPart(cleanPass) === ADMIN_PASS_HASH
  );
}

export function loadAdminSession(): AdminSession | null {
  clearLegacyAdminKeys();
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAdminSessionPayload>;
    if (
      typeof parsed.t !== 'string' ||
      !parsed.t ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp) ||
      typeof parsed.sig !== 'string'
    ) {
      window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
      return null;
    }

    if (parsed.exp <= Date.now()) {
      window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
      return null;
    }

    const serverVerified = Boolean(parsed.srv);
    const expectedSig = computeSessionSignature(parsed.t, parsed.exp, serverVerified);
    if (parsed.sig !== expectedSig) {
      window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
      return null;
    }

    return {
      token: parsed.t,
      expiresAt: parsed.exp,
      serverVerified,
    };
  } catch {
    try {
      window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    return null;
  }
}

export function isAdminAuthenticated(): boolean {
  return loadAdminSession() !== null;
}

export function loginAdmin(username: string, password: string): { ok: boolean; error?: string } {
  if (!verifyAdminCredentials(username, password)) {
    return { ok: false, error: 'Username atau password tidak valid.' };
  }
  const expiresAt = Date.now() + ADMIN_SESSION_TTL_MS;
  persistAdminSession(generateOpaqueToken(), expiresAt, false);
  return { ok: true };
}

export async function loginAdminAsync(
  username: string,
  password: string
): Promise<{
  ok: boolean;
  serverVerified?: boolean;
  cloudWarning?: string;
  error?: string;
}> {
  const cleanUser = username.trim().toLowerCase();
  const cleanPass = password.trim();
  if (!cleanUser || !cleanPass) {
    return { ok: false, error: 'Masukkan username dan password.' };
  }

  let cloudErrorDetail: string | null = null;

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      if (client) {
        const { data, error } = await client.rpc('admin_login', {
          p_username: cleanUser,
          p_password: cleanPass,
        });

        if (!error && data && typeof data === 'object') {
          const res = data as { ok?: boolean; token?: string; expires_at?: string; error?: string };
          if (!res.ok || !res.token) {
            return { ok: false, error: res.error || 'Username atau password tidak valid.' };
          }
          const expiresAt = Date.parse(res.expires_at || '') || Date.now() + ADMIN_SESSION_TTL_MS;
          persistAdminSession(res.token, expiresAt, true);
          return { ok: true, serverVerified: true };
        }

        if (error) {
          cloudErrorDetail = isMissingRpcError(error)
            ? 'Fungsi `admin_login` belum terpasang di Supabase.'
            : error.message || 'Gagal menghubungi RPC admin_login di Supabase.';
        }
      }
    } catch (err) {
      cloudErrorDetail =
        err instanceof Error ? err.message : 'Koneksi ke server Supabase terputus.';
    }
  }

  const localRes = loginAdmin(cleanUser, cleanPass);
  if (!localRes.ok) {
    return localRes;
  }

  if (isSupabaseConfigured()) {
    const warning = `${cloudErrorDetail || 'Sesi admin berjalan di mode lokal.'} Jalankan SQL migration 016_fix_admin_early_access_cloud_sync.sql di Supabase lalu login ulang Admin agar link tersinkron lintas browser.`;
    setEarlyAccessCloudSyncState({ status: 'error', message: warning });
    return { ok: true, serverVerified: false, cloudWarning: warning };
  }

  setEarlyAccessCloudSyncState({
    status: 'local-only',
    message: 'Supabase belum dikonfigurasi — link hanya tersimpan di browser ini.',
  });
  return { ok: true, serverVerified: false };
}

export function logoutAdmin(): void {
  const current = loadAdminSession();
  clearLegacyAdminKeys();
  if (current?.serverVerified && isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      if (client) {
        void client.rpc('admin_logout', { p_token: current.token });
      }
    } catch {
      // Ignore network errors on logout
    }
  }

  // When cloud is enabled, strip private invite links from localStorage upon logout
  if (isSupabaseConfigured() && typeof window !== 'undefined' && window.localStorage) {
    try {
      const local = loadEarlyAccessConfig();
      if (local.links.length > 0) {
        window.localStorage.setItem(
          EARLY_ACCESS_CONFIG_KEY,
          JSON.stringify({ ...local, links: [] })
        );
      }
    } catch {
      // Ignore storage errors
    }
  }

  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent('carousel:admin-updated', { detail: { active: false } }));
    } catch {
      // Ignore storage errors
    }
  }
}

function defaultEarlyAccessConfig(): EarlyAccessConfig {
  return {
    gateEnabled: false,
    headline: 'Akses Privat Cozel — Early Access',
    message:
      'Aplikasi ini sedang dalam tahap uji coba terbatas sebelum rilis publik. Buka melalui link undangan Early Access atau masukkan kode akses Anda.',
    links: [],
    updatedAt: new Date().toISOString(),
  };
}

export function loadEarlyAccessConfig(): EarlyAccessConfig {
  const fallback = defaultEarlyAccessConfig();
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(EARLY_ACCESS_CONFIG_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<EarlyAccessConfig>;
    return {
      gateEnabled: Boolean(parsed.gateEnabled),
      headline:
        typeof parsed.headline === 'string' && parsed.headline.trim()
          ? parsed.headline
          : fallback.headline,
      message:
        typeof parsed.message === 'string' && parsed.message.trim()
          ? parsed.message
          : fallback.message,
      links: Array.isArray(parsed.links) ? parsed.links : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : fallback.updatedAt,
    };
  } catch {
    return fallback;
  }
}

async function pushEarlyAccessToCloud(
  config: EarlyAccessConfig
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    setEarlyAccessCloudSyncState({
      status: 'local-only',
      message: 'Supabase tidak dikonfigurasi — perubahan tersimpan di browser ini saja.',
    });
    return { ok: false };
  }
  const session = loadAdminSession();
  if (!session || !session.serverVerified) {
    setEarlyAccessCloudSyncState({
      status: 'local-only',
      message:
        'Sesi admin berjalan lokal (belum terverifikasi server Supabase). Jalankan SQL 016_fix_admin_early_access_cloud_sync.sql lalu login ulang Admin agar tersinkron lintas browser.',
    });
    return { ok: false };
  }

  try {
    const client = getSupabaseClient();
    if (!client) return { ok: false };
    const { error } = await client.rpc('admin_save_early_access_config', {
      p_token: session.token,
      p_gate_enabled: config.gateEnabled,
      p_headline: config.headline,
      p_message: config.message,
      p_links: config.links,
    });
    if (error) {
      if (/unauthorized/i.test(error.message || '')) {
        logoutAdmin();
      }
      setEarlyAccessCloudSyncState({ status: 'error', message: error.message });
      return { ok: false, error: error.message };
    }
    setEarlyAccessCloudSyncState({
      status: 'synced',
      syncedAt: new Date().toISOString(),
    });
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal menyimpan Early Access ke cloud.';
    setEarlyAccessCloudSyncState({ status: 'error', message: msg });
    return { ok: false, error: msg };
  }
}

export function saveEarlyAccessConfig(config: EarlyAccessConfig): EarlyAccessConfig {
  const stamped: EarlyAccessConfig = {
    ...config,
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(EARLY_ACCESS_CONFIG_KEY, JSON.stringify(stamped));
      window.dispatchEvent(new CustomEvent('carousel:early-access-updated', { detail: stamped }));
    } catch {
      // Ignore storage quota issues
    }
  }
  void pushEarlyAccessToCloud(stamped);
  return stamped;
}

/**
 * Visitor-safe sync: calls `get_early_access_public_status` RPC and NEVER receives
 * private invite link codes from the database.
 */
export async function syncEarlyAccessFromCloud(): Promise<EarlyAccessConfig> {
  const local = loadEarlyAccessConfig();
  if (!isSupabaseConfigured()) return local;

  try {
    const client = getSupabaseClient();
    if (!client) return local;

    const { data, error } = await client.rpc('get_early_access_public_status');
    if (error || !data || typeof data !== 'object') return local;

    const payload = data as {
      gate_enabled?: boolean;
      headline?: string;
      message?: string;
      updated_at?: string;
    };

    const next: EarlyAccessConfig = {
      gateEnabled: Boolean(payload.gate_enabled),
      headline: typeof payload.headline === 'string' && payload.headline ? payload.headline : local.headline,
      message: typeof payload.message === 'string' && payload.message ? payload.message : local.message,
      links: isAdminAuthenticated() ? local.links : [],
      updatedAt: typeof payload.updated_at === 'string' ? payload.updated_at : local.updatedAt,
    };

    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(EARLY_ACCESS_CONFIG_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('carousel:early-access-updated', { detail: next }));
    }
    return next;
  } catch {
    return local;
  }
}

export interface RemoteAdminEarlyAccessPayload {
  exists?: boolean;
  gate_enabled?: boolean;
  headline?: string;
  message?: string;
  links?: EarlyAccessLink[];
  updated_at?: string;
}

/**
 * Pure merge resolver between local browser Early Access state and cloud row.
 * When the cloud row has never been created (`exists === false`) and this browser holds
 * legacy local links, preserves local links and instructs the caller to upload them to cloud.
 */
export function resolveAdminEarlyAccessSyncMerge(
  local: EarlyAccessConfig,
  remote: RemoteAdminEarlyAccessPayload
): { merged: EarlyAccessConfig; shouldPushLocalToCloud: boolean } {
  if (remote.exists === false && local.links.length > 0) {
    return {
      merged: local,
      shouldPushLocalToCloud: true,
    };
  }

  return {
    merged: {
      gateEnabled: Boolean(remote.gate_enabled),
      headline: typeof remote.headline === 'string' ? remote.headline : local.headline,
      message: typeof remote.message === 'string' ? remote.message : local.message,
      links: Array.isArray(remote.links) ? remote.links : [],
      updatedAt:
        typeof remote.updated_at === 'string' ? remote.updated_at : new Date().toISOString(),
    },
    shouldPushLocalToCloud: false,
  };
}

/**
 * Authenticated Admin sync: fetches full invite link configuration via server-verified token.
 */
export async function syncAdminEarlyAccessConfigFromCloud(): Promise<EarlyAccessConfig> {
  const local = loadEarlyAccessConfig();
  const session = loadAdminSession();
  if (!session) return local;
  if (!isSupabaseConfigured()) {
    setEarlyAccessCloudSyncState({
      status: 'local-only',
      message: 'Supabase tidak dikonfigurasi — link hanya tersimpan di browser ini.',
    });
    return local;
  }
  if (!session.serverVerified) {
    setEarlyAccessCloudSyncState({
      status: 'local-only',
      message:
        'Sesi admin aktif secara lokal (belum Server Verified). Jalankan SQL 016_fix_admin_early_access_cloud_sync.sql lalu login ulang Admin agar link terbaca di semua browser.',
    });
    return local;
  }

  try {
    const client = getSupabaseClient();
    if (!client) return local;
    const { data, error } = await client.rpc('admin_get_early_access_config', {
      p_token: session.token,
    });

    if (error) {
      if (/unauthorized/i.test(error.message || '')) {
        logoutAdmin();
      }
      setEarlyAccessCloudSyncState({ status: 'error', message: error.message });
      return local;
    }

    if (!data || typeof data !== 'object') return local;
    const payload = data as RemoteAdminEarlyAccessPayload;
    const { merged, shouldPushLocalToCloud } = resolveAdminEarlyAccessSyncMerge(local, payload);

    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(EARLY_ACCESS_CONFIG_KEY, JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent('carousel:early-access-updated', { detail: merged }));
    }

    if (shouldPushLocalToCloud) {
      await pushEarlyAccessToCloud(merged);
    } else {
      setEarlyAccessCloudSyncState({
        status: 'synced',
        syncedAt: new Date().toISOString(),
      });
    }
    return merged;
  } catch (err) {
    setEarlyAccessCloudSyncState({
      status: 'error',
      message: err instanceof Error ? err.message : 'Gagal menarik konfigurasi Early Access.',
    });
    return local;
  }
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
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
  return `COZEL-${suffix}`;
}

export function buildEarlyAccessUrl(code: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://cozel.app';
  return `${origin}/?ea=${encodeURIComponent(code.trim())}`;
}

export function isLinkUsable(link: EarlyAccessLink, nowMs = Date.now()): boolean {
  if (!link.active) return false;
  if (link.expiresAt) {
    const exp = Date.parse(link.expiresAt);
    if (Number.isFinite(exp) && exp <= nowMs) return false;
  }
  if (typeof link.maxUses === 'number' && link.maxUses > 0 && link.uses >= link.maxUses) {
    return false;
  }
  return true;
}

export function createEarlyAccessLink(options: {
  label: string;
  expiryHours?: number | null;
  maxUses?: number | null;
}): { config: EarlyAccessConfig; link: EarlyAccessLink } {
  const current = loadEarlyAccessConfig();
  const now = Date.now();
  const link: EarlyAccessLink = {
    id: createId('ea'),
    code: generateInviteCode(),
    label: options.label.trim() || `Tester ${current.links.length + 1}`,
    active: true,
    createdAt: new Date(now).toISOString(),
    expiresAt:
      typeof options.expiryHours === 'number' && options.expiryHours > 0
        ? new Date(now + options.expiryHours * 3600_000).toISOString()
        : null,
    maxUses: typeof options.maxUses === 'number' && options.maxUses > 0 ? options.maxUses : null,
    uses: 0,
    lastUsedAt: null,
  };
  const next = saveEarlyAccessConfig({
    ...current,
    links: [link, ...current.links],
  });
  return { config: next, link };
}

export function toggleEarlyAccessLink(linkId: string): EarlyAccessConfig {
  const current = loadEarlyAccessConfig();
  return saveEarlyAccessConfig({
    ...current,
    links: current.links.map((l) => (l.id === linkId ? { ...l, active: !l.active } : l)),
  });
}

export function deleteEarlyAccessLink(linkId: string): EarlyAccessConfig {
  const current = loadEarlyAccessConfig();
  return saveEarlyAccessConfig({
    ...current,
    links: current.links.filter((l) => l.id !== linkId),
  });
}

export function setEarlyAccessGateEnabled(enabled: boolean): EarlyAccessConfig {
  const current = loadEarlyAccessConfig();
  return saveEarlyAccessConfig({
    ...current,
    gateEnabled: enabled,
  });
}

export function updateEarlyAccessCopy(headline: string, message: string): EarlyAccessConfig {
  const current = loadEarlyAccessConfig();
  return saveEarlyAccessConfig({
    ...current,
    headline: headline.trim() || current.headline,
    message: message.trim() || current.message,
  });
}

export function loadStoredEarlyAccessGrant(): EarlyAccessGrant | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(EARLY_ACCESS_GRANT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EarlyAccessGrant>;
    if (!parsed.code || !parsed.grantedAt) return null;
    return {
      code: parsed.code,
      label: parsed.label || parsed.code,
      grantedAt: parsed.grantedAt,
    };
  } catch {
    return null;
  }
}

export function clearEarlyAccessGrant(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(EARLY_ACCESS_GRANT_KEY);
  } catch {
    // Ignore storage error
  }
}

function saveGrantLocally(grant: EarlyAccessGrant): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(EARLY_ACCESS_GRANT_KEY, JSON.stringify(grant));
    } catch {
      // Ignore quota issues
    }
  }
}

export function validateAndConsumeEarlyAccessCode(rawCode: string): {
  ok: boolean;
  reason?: string;
  grant?: EarlyAccessGrant;
} {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) {
    return { ok: false, reason: 'Masukkan kode Early Access terlebih dahulu.' };
  }
  if (isRevokedEarlyAccessCode(normalized)) {
    clearEarlyAccessGrant();
    return {
      ok: false,
      reason: 'Link Early Access ini telah ditutup oleh pemilik workspace dan tidak dapat digunakan lagi.',
    };
  }
  const config = loadEarlyAccessConfig();
  const target = config.links.find((l) => l.code.toUpperCase() === normalized);
  if (!target) {
    return { ok: false, reason: 'Kode Early Access tidak ditemukan.' };
  }
  if (!target.active) {
    return { ok: false, reason: 'Link Early Access ini telah dinonaktifkan.' };
  }
  if (target.expiresAt && Date.parse(target.expiresAt) <= Date.now()) {
    return { ok: false, reason: 'Masa aktif link Early Access ini sudah habis.' };
  }
  if (typeof target.maxUses === 'number' && target.maxUses > 0 && target.uses >= target.maxUses) {
    return { ok: false, reason: 'Batas pemakaian link Early Access ini sudah tercapai.' };
  }

  const nowIso = new Date().toISOString();
  const grant: EarlyAccessGrant = {
    code: target.code,
    label: target.label,
    grantedAt: nowIso,
  };

  saveGrantLocally(grant);

  saveEarlyAccessConfig({
    ...config,
    links: config.links.map((l) =>
      l.id === target.id ? { ...l, uses: l.uses + 1, lastUsedAt: nowIso } : l
    ),
  });

  return { ok: true, grant };
}

export async function validateAndConsumeEarlyAccessCodeAsync(rawCode: string): Promise<{
  ok: boolean;
  reason?: string;
  grant?: EarlyAccessGrant;
}> {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) {
    return { ok: false, reason: 'Masukkan kode Early Access terlebih dahulu.' };
  }
  if (isRevokedEarlyAccessCode(normalized)) {
    clearEarlyAccessGrant();
    return {
      ok: false,
      reason: 'Link Early Access ini telah ditutup oleh pemilik workspace dan tidak dapat digunakan lagi.',
    };
  }

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      if (client) {
        const { data, error } = await client.rpc('verify_early_access_code', {
          p_code: normalized,
        });

        if (!error && data && typeof data === 'object') {
          const res = data as {
            ok?: boolean;
            reason?: string;
            code?: string;
            label?: string;
            granted_at?: string;
          };
          if (!res.ok) {
            return { ok: false, reason: res.reason || 'Kode Early Access tidak valid.' };
          }
          const grant: EarlyAccessGrant = {
            code: res.code || normalized,
            label: res.label || normalized,
            grantedAt: res.granted_at || new Date().toISOString(),
          };
          saveGrantLocally(grant);
          return { ok: true, grant };
        }

        if (error && !isMissingRpcError(error)) {
          return { ok: false, reason: 'Gagal memverifikasi kode akses.' };
        }
      }
    } catch {
      // Fallback only when offline / RPC absent
    }
  }

  return validateAndConsumeEarlyAccessCode(normalized);
}

export function isCurrentVisitorAllowed(config = loadEarlyAccessConfig()): boolean {
  if (isAdminAuthenticated()) return true;
  const grant = loadStoredEarlyAccessGrant();
  if (grant && isRevokedEarlyAccessCode(grant.code)) {
    clearEarlyAccessGrant();
    return false;
  }
  if (!config.gateEnabled) return true;
  if (!grant) return false;
  const match = config.links.find((l) => l.code.toUpperCase() === grant.code.toUpperCase());
  if (!match) return false;
  if (!match.active) return false;
  if (match.expiresAt && Date.parse(match.expiresAt) <= Date.now()) return false;
  return true;
}

export async function checkVisitorAllowedAsync(config = loadEarlyAccessConfig()): Promise<boolean> {
  if (isAdminAuthenticated()) return true;
  const grant = loadStoredEarlyAccessGrant();
  if (grant && isRevokedEarlyAccessCode(grant.code)) {
    clearEarlyAccessGrant();
    return false;
  }
  if (!config.gateEnabled) return true;
  if (!grant) return false;

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      if (client) {
        const { data, error } = await client.rpc('check_early_access_grant', {
          p_code: grant.code,
        });
        if (!error && data && typeof data === 'object') {
          return Boolean((data as { allowed?: boolean }).allowed);
        }
      }
    } catch {
      // Fallback to local evaluation when offline
    }
  }

  return isCurrentVisitorAllowed(config);
}

export async function collectAdminUsageStats(): Promise<AdminUsageStats> {
  const [projects, chatSessions, uploadedFonts, storedAssets, exportCount] = await Promise.all([
    db.projects.toArray().catch(() => []),
    db.chatSessions.toArray().catch(() => []),
    db.fonts.count().catch(() => 0),
    db.assets.count().catch(() => 0),
    db.exportHistory.count().catch(() => 0),
  ]);

  const nowMs = Date.now();
  const activeSessions = chatSessions.filter((s) => Date.parse(s.expiresAt) > nowMs);
  const totalChatMessages = activeSessions.reduce((acc, s) => acc + (s.messages?.length || 0), 0);
  const totalSlides = projects.reduce((acc, p) => acc + (p.slides?.length || 0), 0);
  const archivedProjects = projects.filter((p) => p.status === 'archived').length;

  const connected = listConnectedProviderRecords();
  const providerBreakdowns = connected.map(({ meta, record }) => ({
    id: meta.id,
    name: meta.name,
    tokensUsed: record.quota?.sessionTokensUsed || 0,
    remainingTokens: record.quota?.remainingTokens,
    remainingCreditsUsd: record.quota?.remainingCreditsUsd,
  }));
  const totalSessionTokens = providerBreakdowns.reduce((sum, p) => sum + p.tokensUsed, 0);

  return {
    totalProjects: projects.length,
    activeProjects: projects.length - archivedProjects,
    archivedProjects,
    totalSlides,
    activeChatSessions24h: activeSessions.length,
    totalChatMessages,
    uploadedFonts,
    storedAssets,
    exportCount,
    connectedProvidersCount: connected.length,
    totalSessionTokens,
    providerBreakdowns,
    supabaseConnected: isSupabaseConfigured(),
    collectedAt: new Date().toISOString(),
  };
}

export interface AdminPlatformUserRow {
  id: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
  lastProjectAt: string | null;
  projectsCount: number;
  brandsCount: number;
  ideationsCount: number;
  scriptsCount: number;
  reviewLinksCount: number;
}

export interface AdminDailySeriesPoint {
  date: string;
  newUsers: number;
  cumulativeUsers: number;
  activeChats: number;
  projectsCreated: number;
  contentItems: number;
}

export interface AdminPlatformAnalytics {
  source: 'cloud' | 'unavailable';
  message?: string;
  collectedAt: string;
  totals: {
    users: number;
    projects: number;
    brands: number;
    chatSessions24h: number;
    ideationBoards: number;
    videoScripts: number;
    analyticsAudits: number;
    clientReviewLinks: number;
    earlyAccessGateEnabled: boolean;
    earlyAccessLinksCount: number;
    broadcastActive: boolean;
  };
  users: AdminPlatformUserRow[];
  dailySeries: AdminDailySeriesPoint[];
}

function createEmptyPlatformAnalytics(message?: string): AdminPlatformAnalytics {
  return {
    source: 'unavailable',
    message,
    collectedAt: new Date().toISOString(),
    totals: {
      users: 0,
      projects: 0,
      brands: 0,
      chatSessions24h: 0,
      ideationBoards: 0,
      videoScripts: 0,
      analyticsAudits: 0,
      clientReviewLinks: 0,
      earlyAccessGateEnabled: false,
      earlyAccessLinksCount: 0,
      broadcastActive: false,
    },
    users: [],
    dailySeries: [],
  };
}

export async function fetchAdminPlatformAnalytics(): Promise<AdminPlatformAnalytics> {
  const session = loadAdminSession();
  const client = getSupabaseClient();
  if (!client || !session?.serverVerified) {
    return createEmptyPlatformAnalytics(
      'Sesi admin lokal atau Supabase belum terhubung. Login ulang sebagai Admin setelah menjalankan SQL 016 & 019 untuk melihat analitik seluruh user.'
    );
  }

  try {
    const { data, error } = await client.rpc('admin_get_platform_analytics', {
      p_token: session.token,
    });

    if (error) {
      if (isMissingRpcError(error)) {
        return createEmptyPlatformAnalytics(
          'Jalankan SQL migration 019_admin_platform_analytics.sql di Supabase untuk mengaktifkan analitik pemakaian & daftar user lintas akun.'
        );
      }
      return createEmptyPlatformAnalytics(
        error.message || 'Gagal memuat analitik platform dari Supabase.'
      );
    }

    if (!data || typeof data !== 'object') {
      return createEmptyPlatformAnalytics('Data analitik platform tidak tersedia.');
    }

    const raw = data as {
      collected_at?: string;
      totals?: Record<string, unknown>;
      users?: Array<Record<string, unknown>>;
      daily_series?: Array<Record<string, unknown>>;
    };
    const t = raw.totals || {};
    const toNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

    const users: AdminPlatformUserRow[] = Array.isArray(raw.users)
      ? raw.users.map((row) => ({
          id: String(row.id || ''),
          displayName: String(row.display_name || 'Creator'),
          email: String(row.email || '-'),
          avatarUrl: typeof row.avatar_url === 'string' && row.avatar_url ? row.avatar_url : null,
          createdAt: typeof row.created_at === 'string' ? row.created_at : null,
          lastSignInAt: typeof row.last_sign_in_at === 'string' ? row.last_sign_in_at : null,
          lastProjectAt: typeof row.last_project_at === 'string' ? row.last_project_at : null,
          projectsCount: toNum(row.projects_count),
          brandsCount: toNum(row.brands_count),
          ideationsCount: toNum(row.ideations_count),
          scriptsCount: toNum(row.scripts_count),
          reviewLinksCount: toNum(row.review_links_count),
        }))
      : [];

    const dailySeries: AdminDailySeriesPoint[] = Array.isArray(raw.daily_series)
      ? raw.daily_series.map((pt) => ({
          date: String(pt.date || ''),
          newUsers: toNum(pt.new_users),
          cumulativeUsers: toNum(pt.cumulative_users),
          activeChats: toNum(pt.active_chats),
          projectsCreated: toNum(pt.projects_created),
          contentItems: toNum(pt.content_items),
        }))
      : [];

    return {
      source: 'cloud',
      collectedAt: typeof raw.collected_at === 'string' ? raw.collected_at : new Date().toISOString(),
      totals: {
        users: toNum(t.users),
        projects: toNum(t.projects),
        brands: toNum(t.brands),
        chatSessions24h: toNum(t.chat_sessions_24h),
        ideationBoards: toNum(t.ideation_boards),
        videoScripts: toNum(t.video_scripts),
        analyticsAudits: toNum(t.analytics_audits),
        clientReviewLinks: toNum(t.client_review_links),
        earlyAccessGateEnabled: Boolean(t.early_access_gate_enabled),
        earlyAccessLinksCount: toNum(t.early_access_links_count),
        broadcastActive: Boolean(t.broadcast_active),
      },
      users,
      dailySeries,
    };
  } catch (err) {
    return createEmptyPlatformAnalytics(
      err instanceof Error ? err.message : 'Gagal terhubung ke analitik cloud.'
    );
  }
}
