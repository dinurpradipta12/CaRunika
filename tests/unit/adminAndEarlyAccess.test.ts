import { createElement } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RequireAdmin } from '@/components/auth/RequireAdmin';
import { EarlyAccessGate } from '@/components/modals/EarlyAccessGate';
import { SettingsDrawer } from '@/components/modals/SettingsDrawer';
import { TopBar } from '@/components/navigation/TopBar';
import { AdminConsolePage } from '@/features/admin/AdminConsolePage';
import { useAuthStore } from '@/stores/useAuthStore';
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

  it('silently redirects non-admin users (guest and regular Google users) away from /admin and reveals nothing', () => {
    // 1) Guest user visiting /admin is silently redirected to /
    useAuthStore.setState({ status: 'guest', user: null, isAdminBypass: false });
    render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/admin'] },
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/',
            element: createElement('div', null, 'Public Create Home'),
          }),
          createElement(Route, {
            path: '/admin',
            element: createElement(
              RequireAdmin,
              null,
              createElement('div', null, 'Secret Admin Panel Content')
            ),
          })
        )
      )
    );
    expect(screen.getByText('Public Create Home')).toBeTruthy();
    expect(screen.queryByText('Secret Admin Panel Content')).toBeNull();
    cleanup();

    // 2) Regular Google-authenticated non-admin user is also silently redirected
    useAuthStore.setState({
      status: 'authenticated',
      user: {
        uid: 'user-1',
        email: 'creator@example.com',
        displayName: 'Creator Satu',
        avatarUrl: null,
      },
      isAdminBypass: false,
    });
    render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/admin'] },
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/',
            element: createElement('div', null, 'Authenticated Home'),
          }),
          createElement(Route, {
            path: '/admin',
            element: createElement(
              RequireAdmin,
              null,
              createElement('div', null, 'Secret Admin Panel Content')
            ),
          })
        )
      )
    );
    expect(screen.getByText('Authenticated Home')).toBeTruthy();
    expect(screen.queryByText('Secret Admin Panel Content')).toBeNull();
    cleanup();

    // 3) Authenticated Admin renders /admin content
    loginAdmin('arunika', 'Ar4925');
    render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/admin'] },
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/',
            element: createElement('div', null, 'Authenticated Home'),
          }),
          createElement(Route, {
            path: '/admin',
            element: createElement(
              RequireAdmin,
              null,
              createElement('div', null, 'Secret Admin Panel Content')
            ),
          })
        )
      )
    );
    expect(screen.getByText('Secret Admin Panel Content')).toBeTruthy();
  });

  it('shows Admin link in TopBar primary nav pill only for authenticated Admins', () => {
    // Non-admin Google user: primary nav appears without Admin link
    useAuthStore.setState({
      status: 'authenticated',
      user: {
        uid: 'user-2',
        email: 'user@example.com',
        displayName: 'Regular User',
        avatarUrl: null,
      },
      isAdminBypass: false,
    });

    render(
      createElement(
        MemoryRouter,
        null,
        createElement(TopBar, { settingsOpen: false, onOpenSettings: () => {} })
      )
    );
    expect(screen.getByRole('link', { name: 'Create' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Decks' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Admin/i })).toBeNull();
    cleanup();

    // Admin user: Admin menu item appears inside primary nav pointing to /admin
    loginAdmin('arunika', 'Ar4925');
    render(
      createElement(
        MemoryRouter,
        null,
        createElement(TopBar, { settingsOpen: false, onOpenSettings: () => {} })
      )
    );
    const adminLinks = screen.getAllByRole('link', { name: /Admin/i });
    expect(adminLinks).toHaveLength(1);
    expect(adminLinks[0].getAttribute('href')).toBe('/admin');
  });

  it('renders AdminConsolePage full-width with dashboard charts and all 5 tabs', async () => {
    loginAdmin('arunika', 'Ar4925');

    const { container } = render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/admin'] },
        createElement(AdminConsolePage)
      )
    );

    const rootEl = container.firstElementChild as HTMLElement | null;
    expect(rootEl?.className).toContain('w-full');
    expect(rootEl?.className).not.toContain('max-w-6xl');

    expect(screen.getByText('Admin & Developer Console')).toBeTruthy();
    expect(screen.getByText(/Tren Total User, Chat Aktif & Konten/i)).toBeTruthy();
    expect(screen.getByText(/Distribusi Fitur & Konten Platform/i)).toBeTruthy();
    expect(screen.getByText(/Aktivitas Konten per User/i)).toBeTruthy();
    expect(screen.getByText(/Chat Aktif, Media & Token AI/i)).toBeTruthy();

    const totalUserSeriesBtn = screen.getByRole('button', { name: 'Total User' });
    fireEvent.click(totalUserSeriesBtn);
    expect(totalUserSeriesBtn.className).toContain('opacity-55');
    fireEvent.click(totalUserSeriesBtn);

    const dashboardTab = screen.getByRole('tab', { name: 'Dashboard' });
    const analyticsTab = screen.getByRole('tab', { name: 'Analitik & User' });
    const earlyAccessTab = screen.getByRole('tab', { name: 'Early Access' });
    const broadcastTab = screen.getByRole('tab', { name: 'Broadcast' });
    const appSettingsTab = screen.getByRole('tab', { name: 'Pengaturan App' });

    expect(dashboardTab.getAttribute('aria-selected')).toBe('true');

    fireEvent.click(analyticsTab);
    expect(analyticsTab.getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByText(/Analitik User & Pemakaian Platform/i)).toBeTruthy();

    fireEvent.click(earlyAccessTab);
    expect(earlyAccessTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText(/Early Access Gate & Link Undangan/i)).toBeTruthy();

    fireEvent.click(broadcastTab);
    expect(broadcastTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText(/Broadcast: What's New in Cozel/i)).toBeTruthy();

    fireEvent.click(appSettingsTab);
    expect(appSettingsTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText(/Tampilan Modal Login \(Foto & Slideshow\)/i)).toBeTruthy();
    expect(screen.getByText(/Pengaturan Aplikasi & Preferensi Global/i)).toBeTruthy();
  });

  it('does not expose an Admin tab inside SettingsDrawer even when Admin is logged in', () => {
    loginAdmin('arunika', 'Ar4925');
    const { container } = render(
      createElement(
        MemoryRouter,
        null,
        createElement(SettingsDrawer, { open: true, onClose: () => {} })
      )
    );

    const dialog = container.querySelector('dialog');
    expect(dialog).toBeTruthy();
    expect(dialog?.textContent).toContain('Profile & Theme');
    expect(dialog?.textContent).toContain('AI & Sync');
    expect(dialog?.textContent).toContain('Export');
    expect(screen.queryByRole('button', { name: /^Admin$/i, hidden: true })).toBeNull();
  });
});
