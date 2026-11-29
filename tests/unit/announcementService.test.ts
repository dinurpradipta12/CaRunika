import { beforeEach, describe, expect, it } from 'vitest';
import {
  collectRemovedStoragePaths,
  generateLatestReleaseAnnouncementDraft,
  getDefaultAnnouncementConfig,
  markBroadcastDismissedForSession,
  markBroadcastSeen,
  muteBroadcastPermanently,
  saveAndBroadcastAnnouncement,
  shouldShowAnnouncementToUser,
} from '@/services/admin/announcementService';

describe("What's New in Cozel Broadcast Service", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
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

  it('generates a populated latest-release announcement draft with multiple Cozel features', () => {
    const base = getDefaultAnnouncementConfig();
    const generated = generateLatestReleaseAnnouncementDraft(base);

    expect(generated.items.length).toBeGreaterThanOrEqual(4);
    expect(generated.versionTag).toBeTruthy();
    expect(generated.items.some((i) => /Threads/i.test(i.title))).toBe(true);
  });

  it('shows once per open session, respects mute permanently, and stops immediately when deactivated', async () => {
    const base = getDefaultAnnouncementConfig();
    expect(base.displayMode).toBe('once_per_broadcast');

    const activeAlways = await saveAndBroadcastAnnouncement(
      { ...base, displayMode: 'always_while_active' },
      { isActive: true, newBroadcastSession: true }
    );
    expect(shouldShowAnnouncementToUser(activeAlways)).toBe(true);

    // Dismissing in current session prevents re-open on focus/polling during same session
    markBroadcastDismissedForSession(activeAlways.broadcastId);
    expect(shouldShowAnnouncementToUser(activeAlways)).toBe(false);

    // Simulated new session in always_while_active would show again unless muted
    sessionStorage.clear();
    expect(shouldShowAnnouncementToUser(activeAlways)).toBe(true);

    // Muting permanently hides even across sessions
    muteBroadcastPermanently(activeAlways.broadcastId);
    sessionStorage.clear();
    expect(shouldShowAnnouncementToUser(activeAlways)).toBe(false);

    // Once per broadcast hides permanently after seen
    const onceConfig = await saveAndBroadcastAnnouncement(
      { ...base, displayMode: 'once_per_broadcast' },
      { isActive: true, newBroadcastSession: true }
    );
    expect(shouldShowAnnouncementToUser(onceConfig)).toBe(true);
    markBroadcastSeen(onceConfig.broadcastId);
    sessionStorage.clear();
    expect(shouldShowAnnouncementToUser(onceConfig)).toBe(false);

    // Stopping broadcast stops display for all users
    const stopped = await saveAndBroadcastAnnouncement(onceConfig, { isActive: false });
    expect(stopped.isActive).toBe(false);
    expect(shouldShowAnnouncementToUser(stopped)).toBe(false);
  });
});
