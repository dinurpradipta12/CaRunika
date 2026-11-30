import { beforeEach, describe, expect, it } from 'vitest';
import {
  deleteChatSession,
  loadActiveChatSessions,
  saveChatSession,
} from '@/services/chat/chatSessionService';
import { generateLocalIdeationTree } from '@/services/ai/ideationEngine';
import {
  deleteIdeationBoard,
  getSavedIdeationById,
  loadSavedIdeations,
  saveIdeationBoard,
} from '@/services/ideation/ideationLibraryService';
import {
  isOwnershipConflictError,
  rekeyLocalChatSession,
} from '@/services/chat/chatSessionService';
import { clearAllLocalData, db } from '@/services/storage/db';
import { buildWorkspaceUserId, localPrefs } from '@/services/storage/localPrefs';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useSettingsStore } from '@/stores/useSettingsStore';

describe('Per-User Workspace Isolation', () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    await clearAllLocalData();
  });

  it('derives normalized workspace user IDs from entered names', () => {
    const id = buildWorkspaceUserId('Dinur Pradipta');
    expect(id).toMatch(/^usr_dinur_pradipta_[a-z0-9]{6}$/);
  });

  it('isolates chat history, settings, and decks completely between distinct users', async () => {
    // User A completes onboarding and saves chat + deck + settings
    const userA = buildWorkspaceUserId('Dinur');
    localPrefs.setWorkspaceUserId(userA);
    await useSettingsStore.getState().completeOnboarding('Dinur', true);

    await saveChatSession({
      id: 'chat-dinur-1',
      title: 'Strategi Konten Dinur',
      messages: [{ id: 'm1', role: 'user', kind: 'chat', text: 'Buat carousel Dinur' }],
      localDraft: {},
      previewData: null,
      selectedTemplateId: 'tpl-monochrome-ink',
      aspectRatio: '4:5',
      createdAt: new Date().toISOString(),
    });
    const dinurProj = await useProjectsStore.getState().createBlankProject({
      title: 'Deck Rahasia Dinur',
    });

    const dinurChats = await loadActiveChatSessions();
    expect(dinurChats.map((c) => c.id)).toEqual(['chat-dinur-1']);
    await useProjectsStore.getState().loadProjects();
    expect(useProjectsStore.getState().projects.map((p) => p.id)).toEqual([dinurProj.id]);

    // Switch to User B (Budi) -> cannot see, modify, or delete User A's chats or decks
    const userB = buildWorkspaceUserId('Budi');
    localPrefs.setWorkspaceUserId(userB);
    await useSettingsStore.getState().completeOnboarding('Budi', true);

    await saveChatSession({
      id: 'chat-budi-1',
      title: 'Konten Budi',
      messages: [{ id: 'm2', role: 'user', kind: 'chat', text: 'Ide konten Budi' }],
      localDraft: {},
      previewData: null,
      selectedTemplateId: 'tpl-monochrome-ink',
      aspectRatio: '4:5',
      createdAt: new Date().toISOString(),
    });
    const budiProj = await useProjectsStore.getState().createBlankProject({
      title: 'Deck Budi',
    });

    const budiChats = await loadActiveChatSessions();
    expect(budiChats.map((c) => c.id)).toEqual(['chat-budi-1']);

    await useProjectsStore.getState().loadProjects();
    expect(useProjectsStore.getState().projects.map((p) => p.id)).toEqual([budiProj.id]);

    // Attempting to delete or read User A's records from User B session has zero effect
    await deleteChatSession('chat-dinur-1');
    await useProjectsStore.getState().deleteProject(dinurProj.id);
    expect(await useProjectsStore.getState().getProjectById(dinurProj.id)).toBeUndefined();
    expect(await db.chatSessions.get('chat-dinur-1')).toBeDefined();
    expect(await db.projects.get(dinurProj.id)).toBeDefined();

    // Switching back to User A restores all of User A's intact chat history and decks
    localPrefs.setWorkspaceUserId(userA);
    const dinurChatsRestored = await loadActiveChatSessions();
    expect(dinurChatsRestored.map((c) => c.id)).toEqual(['chat-dinur-1']);
    await useProjectsStore.getState().loadProjects();
    expect(useProjectsStore.getState().projects.map((p) => p.id)).toEqual([dinurProj.id]);
  });

  it('isolates saved Content Ideation boards strictly per user', async () => {
    const userA = buildWorkspaceUserId('Dinur');
    localPrefs.setWorkspaceUserId(userA);
    const treeA = generateLocalIdeationTree({
      mainNiche: 'Agency Dinur',
      products: ['Audit', 'Retainer', 'Workshop'],
      audience: 'UMKM',
      specificNiche: 'UMKM naik omzet',
      brandObjective: 'Inbound Leads',
    });
    const savedA = await saveIdeationBoard({
      id: 'idea-dinur-1',
      title: 'Ideation Rahasia Dinur',
      tree: treeA,
      chatMessages: [{ id: 'u1', role: 'user', text: '/ideation' }],
    });

    const listA = await loadSavedIdeations();
    expect(listA.map((b) => b.id)).toEqual([savedA.id]);

    // Switch to User B -> cannot list, open, update, or delete User A's ideation board
    const userB = buildWorkspaceUserId('Siti');
    localPrefs.setWorkspaceUserId(userB);
    expect(await loadSavedIdeations()).toEqual([]);
    expect(await getSavedIdeationById(savedA.id)).toBeNull();
    await deleteIdeationBoard(savedA.id);
    expect(await db.ideationBoards.get(savedA.id)).toBeDefined();

    // User B saves their own ideation -> only User B's board is visible
    const treeB = generateLocalIdeationTree({
      mainNiche: 'Klinik Siti',
      products: ['Facial', 'Serum', 'Konsul'],
      audience: 'Dewasa Muda',
      specificNiche: 'Perawatan kulit sensitif',
      brandObjective: 'Booking Klinik',
    });
    const savedB = await saveIdeationBoard({
      id: 'idea-siti-1',
      title: 'Ideation Klinik Siti',
      tree: treeB,
    });
    expect((await loadSavedIdeations()).map((b) => b.id)).toEqual([savedB.id]);

    // Switch back to User A -> User A still sees only User A's board
    localPrefs.setWorkspaceUserId(userA);
    expect((await loadSavedIdeations()).map((b) => b.id)).toEqual([savedA.id]);
    expect(await getSavedIdeationById(savedB.id)).toBeNull();
  });

  it('detects Supabase ownership/RLS 403 conflict errors accurately', () => {
    expect(isOwnershipConflictError({ code: '42501', message: 'Forbidden' })).toBe(true);
    expect(isOwnershipConflictError({ status: 403 })).toBe(true);
    expect(isOwnershipConflictError({ message: 'Cross-user modification denied' })).toBe(true);
    expect(
      isOwnershipConflictError({
        message: 'new row violates row-level security policy for table "chat_sessions"',
      })
    ).toBe(true);
    expect(isOwnershipConflictError({ message: 'Failed to fetch' })).toBe(false);
    expect(isOwnershipConflictError(null)).toBe(false);
  });

  it('re-keys a colliding local chat session to a fresh chat_* ID while preserving data', async () => {
    const owner = 'sb_user_google_123';
    localPrefs.setWorkspaceUserId(owner);

    const saved = await saveChatSession({
      id: 'chat_colliding_id_1',
      title: 'Sesi Konflik 403',
      messages: [{ id: 'm1', role: 'user', kind: 'chat', text: 'Halo Cozel' }],
      localDraft: { topic: 'Testing' },
      previewData: null,
      selectedTemplateId: 'tpl-monochrome-ink',
      aspectRatio: '4:5',
      createdAt: new Date().toISOString(),
    });

    const rekeyed = await rekeyLocalChatSession(saved);

    expect(rekeyed.id).toMatch(/^chat_/);
    expect(rekeyed.id).not.toBe('chat_colliding_id_1');
    expect(rekeyed.title).toBe('Sesi Konflik 403');
    expect(rekeyed.messages).toHaveLength(1);
    expect(rekeyed.ownerId).toBe(owner);
    expect(rekeyed.syncStatus).toBe('pending');

    expect(await db.chatSessions.get('chat_colliding_id_1')).toBeUndefined();
    const persisted = await db.chatSessions.get(rekeyed.id);
    expect(persisted?.title).toBe('Sesi Konflik 403');
    expect(persisted?.ownerId).toBe(owner);
  });
});
