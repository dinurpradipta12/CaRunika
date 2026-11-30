import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { TopBar } from '@/components/navigation/TopBar';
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
    await clearAllLocalData();
    useAuthStore.setState({
      status: 'guest',
      user: null,
      initialized: true,
      syncingCloud: false,
      authModalOpen: false,
      authModalReason: null,
      authError: null,
      forceGateForTest: false,
    });
  });

  afterEach(() => {
    cleanup();
    useAuthStore.setState({
      status: 'guest',
      user: null,
      forceGateForTest: false,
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
});
