import { createElement } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WhatsNewModal } from '@/components/modals/WhatsNewModal';
import { AdminPanel } from '@/components/settings/AdminPanel';
import {
  collectRemovedStoragePaths,
  generateLatestReleaseAnnouncementDraft,
  getDefaultAnnouncementConfig,
  getVisibleAnnouncementItems,
  markBroadcastDismissedForSession,
  markBroadcastSeen,
  muteBroadcastPermanently,
  previewAnnouncementLocally,
  saveAndBroadcastAnnouncement,
  shouldShowAnnouncementToUser,
} from '@/services/admin/announcementService';
import { useSettingsStore } from '@/stores/useSettingsStore';

describe("What's New in Cozel Broadcast Service", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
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

  it('filters hidden items from user broadcast while preserving them in admin draft state', async () => {
    const base = generateLatestReleaseAnnouncementDraft();
    const mixedItems = base.items.map((it, idx) => ({
      ...it,
      visible: idx % 2 === 0,
    }));

    const visibleOnly = getVisibleAnnouncementItems(mixedItems);
    expect(visibleOnly.length).toBeGreaterThan(0);
    expect(visibleOnly.length).toBeLessThan(mixedItems.length);
    expect(visibleOnly.every((it) => it.visible !== false)).toBe(true);

    // Saving preserves both visible and hidden items so Admin can toggle them later
    const saved = await saveAndBroadcastAnnouncement(
      { ...base, items: mixedItems },
      { isActive: true, newBroadcastSession: true }
    );
    expect(saved.items).toHaveLength(mixedItems.length);
    expect(shouldShowAnnouncementToUser(saved)).toBe(true);

    // If all items are hidden, broadcast is not shown to users
    const allHidden = {
      ...saved,
      items: saved.items.map((it) => ({ ...it, visible: false })),
    };
    expect(getVisibleAnnouncementItems(allHidden.items)).toEqual([]);
    expect(shouldShowAnnouncementToUser(allHidden)).toBe(false);
  });

  it('allows Admin to choose visible features after Generate Update Terbaru and shows only selected ones in WhatsNewModal', async () => {
    useSettingsStore.setState((state) => ({
      ...state,
      settings: { ...state.settings, onboardingCompleted: true },
    }));

    render(createElement(AdminPanel, { section: 'broadcast', hideHeader: true }));

    // Generate full feature draft
    fireEvent.click(screen.getByRole('button', { name: /Generate Update Terbaru/i }));
    const checkboxes = screen.getAllByRole('checkbox', { name: /Tampilkan item/i });
    expect(checkboxes.length).toBeGreaterThanOrEqual(4);

    // Uncheck the first generated feature so it is hidden from users
    fireEvent.click(checkboxes[0]);
    expect(screen.getByText(new RegExp(`${checkboxes.length - 1} / ${checkboxes.length} fitur tampil ke user`))).toBeTruthy();

    // Preview in WhatsNewModal renders ONLY visible items (omits the unchecked first item)
    cleanup();
    const draft = generateLatestReleaseAnnouncementDraft();
    const hiddenTitle = draft.items[0].title;
    const keptTitle = draft.items[1].title;
    const selectiveConfig = {
      ...draft,
      items: draft.items.map((it, idx) => (idx === 0 ? { ...it, visible: false } : it)),
    };

    render(createElement(WhatsNewModal));
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      previewAnnouncementLocally(selectiveConfig);
    });

    expect(await screen.findByText(`Daftar Update (${draft.items.length - 1})`)).toBeTruthy();
    expect(screen.queryByText(hiddenTitle)).toBeNull();
    expect(screen.getAllByText(keptTitle).length).toBeGreaterThanOrEqual(1);
  });
});
