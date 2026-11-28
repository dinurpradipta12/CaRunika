import { beforeEach, describe, expect, it } from 'vitest';
import {
  CHAT_SESSION_TTL_MS,
  loadActiveChatSessions,
  pruneExpiredChatSessions,
  saveChatSession,
} from '@/services/chat/chatSessionService';
import { clearAllLocalData, db } from '@/services/storage/db';
import { resolveProjectConflict } from '@/services/sync/syncEngine';
import { useProjectsStore } from '@/stores/useProjectsStore';

describe('Local-First Storage & Sync Conflict Handling', () => {
  beforeEach(async () => {
    await clearAllLocalData();
  });

  it('saves, reloads, creates version snapshots, and restores earlier versions in IndexedDB', async () => {
    const proj = await useProjectsStore.getState().createBlankProject({
      title: 'Persistence Test',
      slideCount: 2,
    });

    const v1 = await useProjectsStore.getState().createVersionSnapshot(proj, 'v1 checkpoint');

    const updated = await useProjectsStore.getState().saveProject({
      ...proj,
      title: 'Modified Title',
    });
    expect(updated.title).toBe('Modified Title');

    const loaded = await useProjectsStore.getState().getProjectById(proj.id);
    expect(loaded?.title).toBe('Modified Title');

    const restored = await useProjectsStore.getState().restoreVersion(v1.id);
    expect(restored?.title).toBe('Persistence Test');
  });

  it('preserves both versions on sync conflict when resolving with keep-both', async () => {
    const localProj = await useProjectsStore.getState().createBlankProject({
      title: 'Conflict Carousel',
      slideCount: 2,
    });
    const cloudProj = {
      ...structuredClone(localProj),
      title: 'Conflict Carousel (Cloud Version)',
      updatedAt: new Date(Date.now() + 5000).toISOString(),
    };

    const conflictId = `conflict_${localProj.id}`;
    await db.syncConflicts.put({
      id: conflictId,
      entityType: 'project',
      entityId: localProj.id,
      title: localProj.title,
      localProject: localProj,
      cloudProject: cloudProj,
      detectedAt: new Date().toISOString(),
    });

    await resolveProjectConflict(conflictId, 'keep-both');

    const all = await db.projects.toArray();
    expect(all).toHaveLength(2);
    expect(all.some((p) => p.title.includes('(Cloud Version)'))).toBe(true);
    expect(all.some((p) => p.title.includes('(Local Conflict Copy)'))).toBe(true);
    expect(await db.syncConflicts.count()).toBe(0);
  });

  it('persists active 24h chat sessions across reloads and prunes sessions expired beyond 24 hours', async () => {
    const now = Date.now();
    await saveChatSession({
      id: 'chat-active-1',
      title: 'Sesi Aktif 24 Jam',
      messages: [{ id: 'u-1', role: 'user', text: 'Buat carousel produktivitas' }],
      localDraft: { topic: 'Produktivitas' },
      previewData: null,
      selectedTemplateId: 'tpl-editorial-ivory',
      aspectRatio: '4:5',
      createdAt: new Date(now - 3600_000).toISOString(),
      updatedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + CHAT_SESSION_TTL_MS).toISOString(),
    });

    await saveChatSession({
      id: 'chat-expired-1',
      title: 'Sesi Kadaluarsa',
      messages: [{ id: 'u-2', role: 'user', text: 'Sesi lama lebih dari 24 jam' }],
      localDraft: {},
      previewData: null,
      selectedTemplateId: 'tpl-monochrome-ink',
      aspectRatio: '4:5',
      createdAt: new Date(now - CHAT_SESSION_TTL_MS - 7200_000).toISOString(),
      updatedAt: new Date(now - CHAT_SESSION_TTL_MS - 3600_000).toISOString(),
      expiresAt: new Date(now - 60_000).toISOString(),
    });

    const pruned = await pruneExpiredChatSessions(now);
    expect(pruned).toBe(1);

    const active = await loadActiveChatSessions();
    expect(active).toHaveLength(1);
    expect(active[0].id).toBe('chat-active-1');
    expect(active[0].selectedTemplateId).toBe('tpl-editorial-ivory');
  });
});
