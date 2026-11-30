import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthSplashOverlay } from '@/components/auth/AuthSplashOverlay';
import { GoogleAuthCard } from '@/components/auth/GoogleAuthCard';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { TopBar } from '@/components/navigation/TopBar';
import { buildGuestChatReply } from '@/features/create-hub/guestAssistantReply';
import LegalDocumentPage from '@/features/legal/LegalDocumentPage';
import {
  loadLocalLoginModalConfig,
  saveLoginModalConfig,
} from '@/services/admin/loginModalConfigService';
import { loginAdmin, logoutAdmin } from '@/services/admin/adminService';
import { generateGoogleNoncePair } from '@/services/supabase/googleIdentity';
import { clearAllLocalData, db } from '@/services/storage/db';
import { migrateLegacyLocalDataToAccount } from '@/services/sync/syncEngine';
import { isGuestRestricted, useAuthStore } from '@/stores/useAuthStore';
import type { Project } from '@/types/project';

function makeMinimalProject(overrides: Partial<Project>): Project {
  const now = new Date().toISOString();
  return {
    id: overrides.id || 'proj_test',
    ownerId: overrides.ownerId,
    title: overrides.title || 'Test Project',
    platform: 'Instagram',
    aspectRatio: '4:5',
    width: 1080,
    height: 1350,
    status: 'draft',
    slides: [],
    exportPreferences: {
      format: 'png',
      jpgQuality: 92,
      includeProjectJsonInZip: true,
      filenamePrefix: 'carousel',
    },
    createdAt: now,
    updatedAt: now,
    syncStatus: overrides.syncStatus || 'local-only',
    ...overrides,
  };
}

describe('Google Auth, Guest Sandbox Gate, and Legacy Migration', () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    logoutAdmin();
    await clearAllLocalData();
    useAuthStore.setState({
      status: 'guest',
      user: null,
      initialized: true,
      syncingCloud: false,
      splashPhase: 'idle',
      authModalOpen: false,
      authModalReason: null,
      authError: null,
      forceGateForTest: false,
      isAdminBypass: false,
    });
  });

  afterEach(() => {
    cleanup();
    logoutAdmin();
    useAuthStore.setState({
      status: 'guest',
      user: null,
      splashPhase: 'idle',
      forceGateForTest: false,
      isAdminBypass: false,
    });
  });

  it('evaluates isGuestRestricted accurately across offline test mode and gated auth mode', () => {
    // Unconfigured test/offline mode remains accessible
    expect(isGuestRestricted({ status: 'guest', forceGateForTest: false })).toBe(false);

    // Gated mode restricts guests and pending loads, then unlocks on authenticated
    expect(isGuestRestricted({ status: 'guest', forceGateForTest: true })).toBe(true);
    expect(isGuestRestricted({ status: 'loading', forceGateForTest: true })).toBe(true);
    expect(isGuestRestricted({ status: 'authenticated', forceGateForTest: true })).toBe(false);
  });

  it('blocks unauthenticated guests from protected routes via <RequireAuth>', () => {
    useAuthStore.setState({
      status: 'guest',
      user: null,
      forceGateForTest: true,
    });

    render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/decks'] },
        createElement(
          RequireAuth,
          { featureName: 'Decks' },
          createElement('div', null, 'Rahasia Halaman Decks')
        )
      )
    );

    expect(screen.getByText('Login Diperlukan')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Masuk dengan Google/i })).toBeTruthy();
    expect(screen.queryByText('Rahasia Halaman Decks')).toBeNull();
  });

  it('renders protected route content once user is authenticated with Google', () => {
    useAuthStore.setState({
      status: 'authenticated',
      user: {
        uid: 'google-uid-1',
        email: 'creator@example.com',
        displayName: 'Dinur Creator',
        avatarUrl: null,
      },
      forceGateForTest: true,
    });

    render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/decks'] },
        createElement(
          RequireAuth,
          { featureName: 'Decks' },
          createElement('div', null, 'Rahasia Halaman Decks')
        )
      )
    );

    expect(screen.getByText('Rahasia Halaman Decks')).toBeTruthy();
    expect(screen.queryByText('Login Diperlukan')).toBeNull();
  });

  it('claims legacy pre-auth local records onto Google account without touching other Google accounts', async () => {
    const now = new Date().toISOString();

    await db.projects.bulkPut([
      makeMinimalProject({ id: 'proj_legacy_usr', ownerId: 'usr_creator_123456', syncStatus: 'local-only' }),
      makeMinimalProject({ id: 'proj_legacy_unowned', ownerId: undefined, syncStatus: 'local-only' }),
      makeMinimalProject({ id: 'proj_other_google', ownerId: 'sb_other_user', syncStatus: 'synced' }),
    ]);

    await db.chatSessions.bulkPut([
      {
        id: 'chat_legacy',
        ownerId: 'usr_creator_123456',
        brandId: null,
        title: 'Legacy Chat',
        messages: [],
        localDraft: {},
        previewData: null,
        selectedTemplateId: 'tpl-monochrome-ink',
        aspectRatio: '4:5',
        createdAt: now,
        updatedAt: now,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        syncStatus: 'local-only',
      },
      {
        id: 'chat_other',
        ownerId: 'sb_other_user',
        brandId: null,
        title: 'Other Google User Chat',
        messages: [],
        localDraft: {},
        previewData: null,
        selectedTemplateId: 'tpl-monochrome-ink',
        aspectRatio: '4:5',
        createdAt: now,
        updatedAt: now,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        syncStatus: 'synced',
      },
    ]);

    const res = await migrateLegacyLocalDataToAccount('sb_user_google_1');
    expect(res.migratedProjects).toBe(2);

    const legacyUsr = await db.projects.get('proj_legacy_usr');
    const legacyUnowned = await db.projects.get('proj_legacy_unowned');
    const otherProj = await db.projects.get('proj_other_google');
    expect(legacyUsr?.ownerId).toBe('sb_user_google_1');
    expect(legacyUsr?.syncStatus).toBe('pending');
    expect(legacyUnowned?.ownerId).toBe('sb_user_google_1');
    expect(otherProj?.ownerId).toBe('sb_other_user');

    const legacyChat = await db.chatSessions.get('chat_legacy');
    const otherChat = await db.chatSessions.get('chat_other');
    expect(legacyChat?.ownerId).toBe('sb_user_google_1');
    expect(legacyChat?.syncStatus).toBe('pending');
    expect(otherChat?.ownerId).toBe('sb_other_user');
  });

  it('shows only the top-right Masuk / Login button in TopBar for guest mode', () => {
    useAuthStore.setState({
      status: 'guest',
      user: null,
      forceGateForTest: true,
    });

    render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/'] },
        createElement(TopBar, { settingsOpen: false, onOpenSettings: () => {} })
      )
    );

    expect(screen.getByRole('button', { name: /Masuk \/ Login/i })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: /Primary/i })).toBeNull();
    expect(screen.queryByText('Decks')).toBeNull();
    expect(screen.queryByText('Copy Prompt')).toBeNull();
    expect(screen.queryByRole('button', { name: /Workspace Settings/i })).toBeNull();
  });

  it('opens hidden AdminLoginModal only when clicking the top-left Cozel logo on GoogleAuthCard', async () => {
    const { container } = render(createElement(GoogleAuthCard));
    const imgs = container.querySelectorAll('img');
    expect(imgs.length).toBeGreaterThanOrEqual(2);

    // Large centered logo in right panel must NOT trigger Admin login
    fireEvent.click(imgs[1]);
    expect(screen.queryByText('Administrator Access')).toBeNull();

    // Stealth click on top-left Cozel logo in showcase panel opens Admin login
    fireEvent.click(imgs[0]);
    expect(await screen.findByText('Administrator Access')).toBeTruthy();
  });

  it('unlocks full workspace and navigation bar when Admin logs in, without staying in guest mode', () => {
    useAuthStore.setState({
      status: 'guest',
      user: null,
      forceGateForTest: true,
      isAdminBypass: false,
    });

    const loginRes = loginAdmin('arunika', 'Ar4925');
    expect(loginRes.ok).toBe(true);
    expect(isGuestRestricted(useAuthStore.getState())).toBe(false);

    render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/'] },
        createElement(TopBar, { settingsOpen: false, onOpenSettings: () => {} })
      )
    );

    expect(screen.getByText('Decks')).toBeTruthy();
    expect(screen.getByText('Copy Prompt')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Workspace Settings/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Masuk \/ Login/i })).toBeNull();

    logoutAdmin();
    expect(isGuestRestricted(useAuthStore.getState())).toBe(true);
  });

  it('renders AuthSplashOverlay only during redirecting/authenticating phases with required message', () => {
    useAuthStore.setState({ splashPhase: 'idle' });
    const { rerender } = render(createElement(AuthSplashOverlay));
    expect(screen.queryByText(/Menyiapkan pengalaman ngonten terbaik kamu/i)).toBeNull();

    useAuthStore.setState({ splashPhase: 'redirecting' });
    rerender(createElement(AuthSplashOverlay));
    expect(screen.getByText(/Menyiapkan pengalaman ngonten terbaik kamu/i)).toBeTruthy();
    expect(screen.getByText(/Mengarahkan ke akun Google kamu/i)).toBeTruthy();

    useAuthStore.setState({ splashPhase: 'authenticating' });
    rerender(createElement(AuthSplashOverlay));
    expect(screen.getByText(/Menyiapkan pengalaman ngonten terbaik kamu/i)).toBeTruthy();
    expect(screen.getByText(/Menyinkronkan workspace & brand kamu/i)).toBeTruthy();
  });

  it('persists single photo and slideshow login modal showcase settings locally', async () => {
    const saved = await saveLoginModalConfig({
      mode: 'slideshow',
      intervalSeconds: 6,
      headline: 'Judul Showcase Custom',
      subtitle: 'Deskripsi showcase custom',
      badgeTitle: 'CozeL Creator',
      badgeSubtitle: 'Cross-device sync',
      slides: [
        { id: 's1', imageUrl: 'https://example.com/1.jpg', caption: 'Slide satu' },
        { id: 's2', imageUrl: 'https://example.com/2.jpg', caption: 'Slide dua' },
      ],
      updatedAt: new Date().toISOString(),
    });

    expect(saved.config.mode).toBe('slideshow');
    expect(saved.config.intervalSeconds).toBe(6);
    expect(saved.config.slides).toHaveLength(2);

    const reloaded = loadLocalLoginModalConfig();
    expect(reloaded.mode).toBe('slideshow');
    expect(reloaded.headline).toBe('Judul Showcase Custom');
    expect(reloaded.slides.map((s) => s.imageUrl)).toEqual([
      'https://example.com/1.jpg',
      'https://example.com/2.jpg',
    ]);
  });

  it('generates zero-API contextual guest chat replies directing users to login', () => {
    const greeting = buildGuestChatReply('Halo Cozel');
    expect(greeting).toMatch(/Mode Tamu/i);
    expect(greeting).toMatch(/masuk/i);

    const topicReply = buildGuestChatReply('Buatkan carousel tentang manajemen keuangan UMKM');
    expect(topicReply).toContain('Buatkan carousel tentang manajemen keuangan UMKM');
    expect(topicReply).toMatch(/Masuk \/ Login Sekarang/i);

    const slashReply = buildGuestChatReply('/ideation');
    expect(slashReply).toContain('/ideation');
    expect(slashReply).toMatch(/Masuk \/ Login Sekarang/i);
  });

  it('generates distinct cryptographic Google GIS nonce pair with valid SHA-256 hex digest', async () => {
    const pair1 = await generateGoogleNoncePair();
    const pair2 = await generateGoogleNoncePair();

    expect(pair1.rawNonce).toMatch(/^[a-f0-9]{32}$/);
    expect(pair1.hashedNonce).toMatch(/^[a-f0-9]{64}$/);
    expect(pair1.rawNonce).not.toBe(pair2.rawNonce);
    expect(pair1.hashedNonce).not.toBe(pair2.hashedNonce);
  });

  it('renders public Privacy Policy and Terms of Service pages cleanly for Google OAuth verification', () => {
    const { rerender } = render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/privacy'] },
        createElement(LegalDocumentPage, { doc: 'privacy' })
      )
    );
    expect(screen.getByRole('heading', { name: 'Privacy Policy' })).toBeTruthy();
    expect(screen.getAllByText(/Google API Services User Data Policy/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/snailmentoringprogram@gmail\.com/i)).toBeTruthy();

    rerender(
      createElement(
        MemoryRouter,
        { initialEntries: ['/terms'] },
        createElement(LegalDocumentPage, { doc: 'terms' })
      )
    );
    expect(screen.getByRole('heading', { name: 'Terms of Service' })).toBeTruthy();
  });
});
