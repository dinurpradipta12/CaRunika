import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildEarlyAccessUrl,
  clearEarlyAccessGrant,
  collectAdminUsageStats,
  createEarlyAccessLink,
  deleteEarlyAccessLink,
  isAdminAuthenticated,
  isCurrentVisitorAllowed,
  loadAdminSession,
  loadEarlyAccessConfig,
  loginAdmin,
  logoutAdmin,
  setEarlyAccessGateEnabled,
  toggleEarlyAccessLink,
  validateAndConsumeEarlyAccessCode,
  verifyAdminCredentials,
} from '@/services/admin/adminService';

describe('Admin Mode & Early Access Gate', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    logoutAdmin();
    clearEarlyAccessGrant();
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
});
