import { describe, expect, it } from 'vitest';
import {
  buildAutoLatestReleaseAnnouncement,
  buildAutoReleaseItemsFromGitLog,
  type ReleaseCommitRecord,
} from '@/services/admin/releaseLogEngine';

describe('releaseLogEngine', () => {
  it('automatically turns any future user-facing commit into a broadcast item at the top', () => {
    const sampleGitLog: ReleaseCommitRecord[] = [
      {
        hash: 'abc1234',
        date: '2026-12-05T10:00:00+08:00',
        subject: 'feat(editor): add AI background remover for uploaded photos',
      },
      {
        hash: 'def5678',
        date: '2026-12-05T09:00:00+08:00',
        subject: 'fix(reels): smooth teleprompter auto-scroll speed',
      },
      {
        hash: 'ghi9012',
        date: '2026-12-05T08:00:00+08:00',
        subject: 'chore: update lockfile dependencies',
      },
      {
        hash: 'sql1111',
        date: '2026-12-05T07:00:00+08:00',
        subject: 'fix(sql): make migration idempotent',
      },
      {
        hash: 'adm2222',
        date: '2026-12-05T06:00:00+08:00',
        subject: 'feat(admin): add bulk CSV invoice export',
      },
    ];

    const items = buildAutoReleaseItemsFromGitLog(sampleGitLog);

    expect(items[0].title).toContain('Carousel Editor');
    expect(items[0].title).toContain('AI background remover');
    expect(items[0].category).toBe('feature');
    expect(items[0].ctaUrl).toBe('/decks');
    expect(items[0].visible).toBe(true);

    expect(items[1].title).toContain('Reels Studio');
    expect(items[1].category).toBe('update');
    expect(items[1].ctaUrl).toBe('/reels');
    expect(items[1].visible).toBe(true);

    // Internal chore & sql commits are excluded
    expect(items.some((i) => i.title.toLowerCase().includes('lockfile'))).toBe(false);
    expect(items.some((i) => i.title.toLowerCase().includes('idempotent'))).toBe(false);

    // Admin-only commits default to visible: false so regular users aren't spammed
    const adminItem = items.find((i) => i.title.includes('Panel Admin'));
    expect(adminItem).toBeDefined();
    expect(adminItem?.visible).toBe(false);
  });

  it('deduplicates curated recent feature groups, preserves uploaded images, and formats versionTag', () => {
    const recentLog: ReleaseCommitRecord[] = [
      {
        hash: '9d020e0',
        date: '2026-12-04T01:54:00+08:00',
        subject: 'fix(themes): render real Google Fonts in previews',
      },
      {
        hash: '170e5d9',
        date: '2026-12-04T01:05:00+08:00',
        subject: 'feat(themes): add Pro-only private My Themes',
      },
      {
        hash: 'f3663b4',
        date: '2026-12-02T05:00:00+08:00',
        subject: 'feat(bio-optimizer): add Pro-only Canva/Figma whiteboard Bio Optimizer',
      },
    ];

    const draft = buildAutoLatestReleaseAnnouncement(
      {
        isActive: false,
        broadcastId: 'bc_prev',
        title: "What's New in Cozel",
        subtitle: '',
        versionTag: '',
        displayMode: 'once_per_broadcast',
        updatedAt: '2026-12-01T00:00:00Z',
        items: [
          {
            id: 'wn_keep_img',
            category: 'feature',
            title: 'My Themes Privat Pro: Ekstrak Gambar AI, JSON/CSV & Gaya Visual',
            description: 'old',
            imageUrl: 'https://cdn.example.com/my-themes.png',
            imageStoragePath: 'my-themes.png',
            visible: true,
          },
        ],
      },
      recentLog
    );

    // Paired theme commits collapsed cleanly into 1 item and preserved existing image
    const myThemeItems = draft.items.filter((i) => i.title.includes('My Themes Privat Pro'));
    expect(myThemeItems).toHaveLength(1);
    expect(myThemeItems[0].id).toBe('wn_keep_img');
    expect(myThemeItems[0].imageUrl).toBe('https://cdn.example.com/my-themes.png');
    expect(myThemeItems[0].imageStoragePath).toBe('my-themes.png');

    expect(draft.items.some((i) => i.title.includes('Bio Optimizer Whiteboard'))).toBe(true);
    expect(draft.versionTag).toContain('#9d020e0');
  });
});
