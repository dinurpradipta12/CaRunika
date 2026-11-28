import { beforeEach, describe, expect, it } from 'vitest';
import {
  deleteChatSession,
  loadActiveChatSessions,
  saveChatSession,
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
});
