import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  consumeLocalQuota,
  parseResilientJson,
  resetLocalQuotaForTesting,
  setLocalPlanForTesting,
} from '@/services/ai/managedAiProxyClient';
import { selectBestPhotosForTopic } from '@/services/assets/assetVaultService';
import {
  ensureEditableComponentIds,
  updateSlideElementStyle,
} from '@/services/studio/carouselStudioEngine';
import type { AssetVaultItem } from '@/types/assetVault';
import { QUOTA_WINDOW_MS } from '@/types/managedAi';

function mockPhoto(id: string, folderName: string, name: string, selected = true): AssetVaultItem {
  return {
    id,
    ownerId: 'u1',
    workspaceId: 'w1',
    folderName,
    name,
    mimeType: 'image/jpeg',
    kind: 'image',
    blob: new Blob(['x'], { type: 'image/jpeg' }),
    aiThumbDataUrl: 'data:image/jpeg;base64,AA==',
    fileSize: 100,
    selected,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

describe('Managed AI resilient JSON parsing', () => {
  it('parses JSON wrapped in markdown fences and trailing commas', () => {
    const raw = 'Berikut hasilnya:\n```json\n{"title": "Test", "slides": [{"headline": "Halo",},],}\n```\nSelesai.';
    const parsed = parseResilientJson<{ title: string; slides: Array<{ headline: string }> }>(raw);
    expect(parsed).not.toBeNull();
    expect(parsed?.title).toBe('Test');
    expect(parsed?.slides[0]?.headline).toBe('Halo');
  });

  it('parses JSON array inside prose text', () => {
    const raw = 'Ini daftar ide: [{"subTopic": "A", "angle": "B"}] semoga cocok.';
    const parsed = parseResilientJson<Array<{ subTopic: string }>>(raw);
    expect(parsed).toHaveLength(1);
    expect(parsed?.[0]?.subTopic).toBe('A');
  });
});

describe('5-Hour Quota Enforcement (Free vs Premium)', () => {
  const owner = 'test-quota-user';
  beforeEach(() => {
    resetLocalQuotaForTesting(owner);
  });

  it('blocks 3rd carousel for Free plan within 5 hours and resets after 5 hours', () => {
    setLocalPlanForTesting('free', 'user', owner);
    const t0 = 1_700_000_000_000;

    const r1 = consumeLocalQuota({ action: 'carousel_generate', isCarouselGenerate: true, ownerId: owner, nowMs: t0 });
    expect(r1.allowed).toBe(true);
    expect(r1.usage.carouselsUsed).toBe(1);
    expect(r1.usage.usagePct).toBe(50);

    const r2 = consumeLocalQuota({ action: 'carousel_generate', isCarouselGenerate: true, ownerId: owner, nowMs: t0 + 1000 });
    expect(r2.allowed).toBe(true);
    expect(r2.usage.carouselsUsed).toBe(2);
    expect(r2.usage.usagePct).toBe(100);

    const r3 = consumeLocalQuota({ action: 'carousel_generate', isCarouselGenerate: true, ownerId: owner, nowMs: t0 + 2000 });
    expect(r3.allowed).toBe(false);
    expect(r3.usage.plan).toBe('free');
    expect(r3.usage.carouselsLimit).toBe(2);

    // After 5 hours -> auto reset
    const r4 = consumeLocalQuota({
      action: 'carousel_generate',
      isCarouselGenerate: true,
      ownerId: owner,
      nowMs: t0 + QUOTA_WINDOW_MS + 1000,
    });
    expect(r4.allowed).toBe(true);
    expect(r4.usage.carouselsUsed).toBe(1);
    expect(r4.usage.usagePct).toBe(50);
  });

  it('allows unlimited carousels for Premium within 10,000 internal quota window', () => {
    setLocalPlanForTesting('premium', 'user', owner);
    const t0 = 1_700_000_000_000;

    for (let i = 1; i <= 5; i++) {
      const r = consumeLocalQuota({ action: 'carousel_generate', isCarouselGenerate: true, ownerId: owner, nowMs: t0 + i });
      expect(r.allowed).toBe(true);
      expect(r.usage.carouselsUsed).toBe(i);
      expect(r.usage.carouselsLimit).toBeNull();
    }
    const last = consumeLocalQuota({ action: 'quick_script', isCarouselGenerate: false, ownerId: owner, nowMs: t0 + 10 });
    expect(last.allowed).toBe(true);
    expect(last.usage.usagePct).toBeGreaterThan(0);
    expect(last.usage.usagePct).toBeLessThan(10);
  });
});

describe('Asset Vault smart photo selection', () => {
  it('prefers matching folder/filename tokens and excludes unselected or duplicated photos', () => {
    const items = [
      mockPhoto('1', 'Umum', 'random.jpg', true),
      mockPhoto('2', 'Produk', 'kopi-latte.jpg', true),
      mockPhoto('3', 'Cover', 'kopi-branding.jpg', true),
      mockPhoto('4', 'Produk', 'hidden-kopi.jpg', false),
    ];

    const picked = selectBestPhotosForTopic(items, 'strategi jualan kopi', 2);
    expect(picked.map((p) => p.id)).toEqual(expect.arrayContaining(['2', '3']));
    expect(picked.map((p) => p.id)).not.toContain('4');

    const next = selectBestPhotosForTopic(items, 'strategi jualan kopi', 2, new Set(picked.map((p) => p.id)));
    expect(next.map((p) => p.id)).toEqual(['1']);
  });
});

describe('Carousel Studio HTML editable component IDs & mutation', () => {
  it('assigns data-cs-el ids and mutates element text and style cleanly', () => {
    const raw = '<div><h1>Judul Awal</h1><p>Isi slide</p></div>';
    const withIds = ensureEditableComponentIds(raw);
    expect(withIds).toContain('data-cs-el="el-0"');
    expect(withIds).toContain('data-cs-el="el-1"');

    const updated = updateSlideElementStyle(withIds, 'el-0', {
      text: 'Judul Baru',
      color: '#ff0000',
      fontSize: '84px',
    });
    expect(updated).toContain('Judul Baru');
    expect(updated).toContain('84px');
  });
});

describe('Menyusun slide dari naskah Create', () => {
  it('memakai semua bagian dan suntingan sampul tanpa meminta penulisan ulang', async () => {
    const { generateCarouselWithAi } = await import('@/services/studio/carouselStudioEngine');
    const client = await import('@/services/ai/managedAiProxyClient');
    const { db } = await import('@/services/storage/db');
    const request = vi.spyOn(client, 'callManagedAiProxy').mockRejectedValue(new Error('Panggilan AI tidak diharapkan'));
    const store = vi.spyOn(db.studioDecks, 'put').mockResolvedValue('deck');
    try {
      const slides = Array.from({ length: 11 }, (_, i) => ({ headline: 'Bagian ' + (i + 1), body: 'Teks <hasil edit> ' + i }));
      const result = await generateCarouselWithAi({topicOrScript: 'Draf', savedScript: {title: 'Judul akhir', slides},
        slideCount: 5, aspectRatio: '4:5', presetId: 'editorial'});
      expect(request).not.toHaveBeenCalled();
      expect(store).toHaveBeenCalledOnce();
      expect(result.deck.title).toBe('Judul akhir');
      expect(result.deck.slides.map(({headline, body}) => ({headline, body}))).toEqual(slides);
      expect(result.deck.slides[0].html).toContain('Teks &lt;hasil edit&gt; 0');
      expect(result.usedLocalFallback).toBe(false);
    } finally {
      request.mockRestore();
      store.mockRestore();
    }
  });
});
