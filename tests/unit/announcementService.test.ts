import { beforeEach, describe, expect, it } from 'vitest';
import {
  collectRemovedStoragePaths,
  getDefaultAnnouncementConfig,
  markBroadcastSeen,
  saveAndBroadcastAnnouncement,
  shouldShowAnnouncementToUser,
} from '@/services/admin/announcementService';

describe("What's New in Cozel Broadcast Service", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('collects orphaned storage paths accurately when an item image is replaced or deleted', () => {
    const prevItems = [
      { id: '1', category: 'feature' as const, title: 'A', description: '', imageStoragePath: 'old-1.webp' },
      { id: '2', category: 'update' as const, title: 'B', description: '', imageStoragePath: 'keep-2.webp' },
    ];
    const nextItems = [
      { id: '1', category: 'feature' as const, title: 'A', description: '', imageStoragePath: 'new-1.webp' },
      { id: '2', category: 'update' as const, title: 'B', description: '', imageStoragePath: 'keep-2.webp' },
    ];
    expect(collectRemovedStoragePaths(prevItems, nextItems)).toEqual(['old-1.webp']);
  });

  it('activates, repeats when always_while_active, respects once_per_broadcast, and hides immediately on stop', async () => {
    const base = getDefaultAnnouncementConfig();
    const active = await saveAndBroadcastAnnouncement(base, {
      isActive: true,
      newBroadcastSession: true,
    });
    expect(active.isActive).toBe(true);
    expect(active.broadcastId).toBeTruthy();

    // Always while active keeps showing even after marked seen
    markBroadcastSeen(active.broadcastId);
    expect(shouldShowAnnouncementToUser(active)).toBe(true);

    // Once per broadcast hides after user clicks close
    const onceConfig = await saveAndBroadcastAnnouncement(
      { ...active, displayMode: 'once_per_broadcast' },
      { isActive: true }
    );
    expect(shouldShowAnnouncementToUser(onceConfig)).toBe(false);

    // Stopping broadcast stops display for all users
    const stopped = await saveAndBroadcastAnnouncement(active, { isActive: false });
    expect(stopped.isActive).toBe(false);
    expect(shouldShowAnnouncementToUser(stopped)).toBe(false);
  });
});
