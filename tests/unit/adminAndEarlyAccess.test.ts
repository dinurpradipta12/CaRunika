import { createElement } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EarlyAccessGate } from '@/components/modals/EarlyAccessGate';
import {
  buildEarlyAccessUrl,
  clearEarlyAccessGrant,
  collectAdminUsageStats,
  createEarlyAccessLink,
  deleteEarlyAccessLink,
  isAdminAuthenticated,
  isCurrentVisitorAllowed,
  isRevokedEarlyAccessCode,
  loadAdminSession,
  loadEarlyAccessConfig,
  loginAdmin,
  logoutAdmin,
  resolveAdminEarlyAccessSyncMerge,
  setEarlyAccessGateEnabled,
  toggleEarlyAccessLink,
  validateAndConsumeEarlyAccessCode,
  validateAndConsumeEarlyAccessCodeAsync,
  verifyAdminCredentials,
} from '@/services/admin/adminService';

describe('Admin Mode & Early Access Gate', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    logoutAdmin();
    clearEarlyAccessGrant();
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
    window.history.replaceState({}, '', '/');
  });

  it('authenticates only valid administrator credentials and rejects forged or expired sessions', () => {
    expect(isAdminAuthenticated()).toBe(false);
    expect(verifyAdminCredentials('wrong', 'pass')).toBe(false);
    expect(verifyAdminCredentials('arunika', 'wrong')).toBe(false);
    expect(loginAdmin('arunika', 'wrong').ok).toBe(false);

    // Forged sessionStorage payload with bad signature must be rejected and cleared
    sessionStorage.setItem(
      '__cz_s_v2',
      JSON.stringify({ t: 'forged-token', exp: Date.now() + 60_000, sig: 'deadbeef' })
    );
    expect(isAdminAuthenticated()).toBe(false);
    expect(sessionStorage.getItem('__cz_s_v2')).toBeNull();

    // Legacy localStorage session key must be rejected and removed
    localStorage.setItem(
      'cozel_admin_session_v1',
      JSON.stringify({ username: 'arunika', loggedInAt: new Date().toISOString() })
    );
    expect(isAdminAuthenticated()).toBe(false);
    expect(localStorage.getItem('cozel_admin_session_v1')).toBeNull();

    // Valid login succeeds and stores opaque signed session in sessionStorage only
    const login = loginAdmin('arunika', 'Ar4925');
    expect(login.ok).toBe(true);
    expect(isAdminAuthenticated()).toBe(true);
    expect(localStorage.getItem('cozel_admin_session_v1')).toBeNull();
    const rawSession = sessionStorage.getItem('__cz_s_v2') || '';
    expect(rawSession).not.toContain('arunika');
    expect(loadAdminSession()?.expiresAt).toBeGreaterThan(Date.now());

    // Tampered expiration invalidates signature
    const parsed = JSON.parse(rawSession) as { t: string; exp: number; sig: string };
    sessionStorage.setItem('__cz_s_v2', JSON.stringify({ ...parsed, exp: parsed.exp + 10_000 }));
    expect(isAdminAuthenticated()).toBe(false);

    loginAdmin('arunika', 'Ar4925');
    logoutAdmin();
    expect(isAdminAuthenticated()).toBe(false);
  });

  it('enforces Early Access links when gate is enabled and revokes immediately when link is toggled off or deleted', async () => {
    // Public access allowed by default while gateEnabled = false
    expect(loadEarlyAccessConfig().gateEnabled).toBe(false);
    expect(isCurrentVisitorAllowed()).toBe(true);

    // Enable gate -> public visitor is blocked
    setEarlyAccessGateEnabled(true);
    expect(isCurrentVisitorAllowed()).toBe(false);

    // Admin bypasses gate anytime
    loginAdmin('arunika', 'Ar4925');
    expect(isCurrentVisitorAllowed()).toBe(true);
    logoutAdmin();

    // Create invite link and verify URL helper
    const { link } = createEarlyAccessLink({
      label: 'Batch Tester 1',
      expiryHours: 24,
      maxUses: 5,
    });
    expect(link.code).toMatch(/^COZEL-/);
    expect(buildEarlyAccessUrl(link.code)).toContain(`?ea=${link.code}`);

    // Consuming valid code grants visitor access and increments usage count
    const consumed = validateAndConsumeEarlyAccessCode(link.code);
    expect(consumed.ok).toBe(true);
    expect(isCurrentVisitorAllowed()).toBe(true);
    expect(loadEarlyAccessConfig().links[0].uses).toBe(1);

    // Turning off the link revokes existing grant immediately
    toggleEarlyAccessLink(link.id);
    expect(isCurrentVisitorAllowed()).toBe(false);

    // Re-enabling restores access, deleting permanently removes it
    toggleEarlyAccessLink(link.id);
    expect(isCurrentVisitorAllowed()).toBe(true);
    deleteEarlyAccessLink(link.id);
    expect(isCurrentVisitorAllowed()).toBe(false);

    // Usage telemetry collects stats safely
    const stats = await collectAdminUsageStats();
    expect(typeof stats.totalProjects).toBe('number');
    expect(typeof stats.totalSessionTokens).toBe('number');
  });

  it('merges cloud Early Access links cleanly and recovers local links when cloud row does not exist yet', () => {
    const sampleLink = {
      id: 'ea_1',
      code: 'COZEL-ALPHA1',
      label: 'Beta User A',
      active: true,
      createdAt: '2026-11-30T00:00:00.000Z',
      expiresAt: null,
      maxUses: 5,
      uses: 1,
      lastUsedAt: null,
    };
    const localWithLinks = {
      gateEnabled: true,
      headline: 'Early Access Private',
      message: 'Private beta',
      links: [sampleLink],
      updatedAt: '2026-11-30T00:00:00.000Z',
    };
    const emptyLocal = {
      gateEnabled: false,
      headline: 'Default',
      message: 'Default msg',
      links: [],
      updatedAt: '2026-11-30T00:00:00.000Z',
    };

    // 1) Cloud has never been initialized (`exists: false`) -> preserves local links & signals upload
    const recover = resolveAdminEarlyAccessSyncMerge(localWithLinks, {
      exists: false,
      gate_enabled: false,
      links: [],
    });
    expect(recover.shouldPushLocalToCloud).toBe(true);
    expect(recover.merged.links).toHaveLength(1);
    expect(recover.merged.links[0].code).toBe('COZEL-ALPHA1');

    // 2) Different/new browser (`emptyLocal`) pulls cloud links (`exists: true`)
    const secondLink = { ...sampleLink, id: 'ea_2', code: 'COZEL-BETA2', label: 'Beta User B' };
    const fromCloud = resolveAdminEarlyAccessSyncMerge(emptyLocal, {
      exists: true,
      gate_enabled: true,
      headline: 'Cloud Title',
      message: 'Cloud Message',
      links: [sampleLink, secondLink],
    });
    expect(fromCloud.shouldPushLocalToCloud).toBe(false);
    expect(fromCloud.merged.gateEnabled).toBe(true);
    expect(fromCloud.merged.links.map((l) => l.code)).toEqual(['COZEL-ALPHA1', 'COZEL-BETA2']);

    // 3) Cloud was initialized (`exists: true`) with intentionally empty links -> honors cloud empty state
    const cloudCleared = resolveAdminEarlyAccessSyncMerge(localWithLinks, {
      exists: true,
      gate_enabled: false,
      links: [],
    });
    expect(cloudCleared.shouldPushLocalToCloud).toBe(false);
    expect(cloudCleared.merged.links).toEqual([]);
  });

  it('permanently revokes COZEL-BKV4A2 and blocks invalid ?ea= invite URLs even when gate is off', async () => {
    expect(isRevokedEarlyAccessCode('cozel-bkv4a2')).toBe(true);
    expect(validateAndConsumeEarlyAccessCode('COZEL-BKV4A2').ok).toBe(false);
    expect((await validateAndConsumeEarlyAccessCodeAsync('COZEL-BKV4A2')).ok).toBe(false);

    // Even if a visitor had COZEL-BKV4A2 cached locally and gateEnabled is false, access is revoked
    localStorage.setItem(
      'cozel_early_access_grant_v1',
      JSON.stringify({ code: 'COZEL-BKV4A2', label: 'Legacy', grantedAt: new Date().toISOString() })
    );
    expect(isCurrentVisitorAllowed()).toBe(false);
    expect(localStorage.getItem('cozel_early_access_grant_v1')).toBeNull();

    // Opening /?ea=COZEL-BKV4A2 when Gate is OFF renders the closed Early Access barrier
    window.history.replaceState({}, '', '/?ea=COZEL-BKV4A2');
    render(createElement(EarlyAccessGate));

    expect(await screen.findByText('Link Early Access Ditutup')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/Link Early Access ini telah ditutup/i);
  });
});
