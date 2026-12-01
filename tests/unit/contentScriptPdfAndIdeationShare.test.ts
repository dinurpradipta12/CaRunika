import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildContentScriptPdfInputFromPlainText,
  exportContentScriptToPdf,
} from '@/services/export/contentScriptPdfExporter';
import {
  createOrRefreshIdeationShareLink,
  getPublicIdeationShareByToken,
} from '@/services/ideation/ideationShareService';
import type { ContentIdeationTree } from '@/types/ideation';

describe('Content Script PDF Exporter & Ideation Public Share', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('builds structured script PDF sections and renders A4 PDF document', () => {
    const input = buildContentScriptPdfInputFromPlainText({
      title: '5 Kesalahan Funnel UMKM',
      platform: 'Instagram Carousel',
      pillar: 'Edukasi',
      funnel: 'TOFU',
      scheduledDate: '2026-12-10',
      scriptText: [
        'Slide 1: Hook\nBanyak UMKM rugi iklan karena funnel bolong.',
        'Slide 2: Masalah\nTraffic ramai tapi tidak ada follow-up.',
        'Slide 3: CTA\nSimpan post ini dan audit funnelmu sekarang.',
      ].join('\n\n'),
    });

    expect(input.sections).toHaveLength(3);
    expect(input.sections[0].label).toBe('Slide 1');
    const doc = exportContentScriptToPdf(input, { save: false });
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });

  it('creates, reuses, and resolves public ideation whiteboard share links', async () => {
    const tree: ContentIdeationTree = {
      planId: 'plan-ideation-1',
      mainNiche: 'Parenting & Keluarga Modern',
      brandObjective: 'Membangun komunitas hangat',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
      values: [
        {
          id: 'val-1',
          name: 'Edukasi',
          percentage: 50,
          pillars: [
            {
              id: 'pil-1',
              name: 'Komunikasi Pasangan',
              generics: [
                {
                  id: 'gen-1',
                  name: 'Resolusi Konflik',
                  specificIdeas: [
                    {
                      id: 'ID-01',
                      title: 'Cara tenang saat pasangan mulai emosi',
                      specificQuestion: 'Kenapa diam kadang lebih melukai?',
                      keyMessage: 'Validasi emosi dulu sebelum kasih solusi.',
                      cta: 'Bagikan ke pasanganmu',
                      primaryFunnel: 'TOFU',
                      status: 'idea',
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const first = await createOrRefreshIdeationShareLink(tree, {
      brandId: 'brand-1',
      brandName: 'Riuh Rasa Suami',
    });
    expect(first.record.shareToken).toMatch(/^idea_/);
    expect(first.shareUrl).toContain(`/ideation-preview/${first.record.shareToken}`);

    // Re-sharing same planId reuses the existing share token
    const second = await createOrRefreshIdeationShareLink(tree, {
      brandId: 'brand-1',
      brandName: 'Riuh Rasa Suami',
    });
    expect(second.record.shareToken).toBe(first.record.shareToken);

    const loaded = await getPublicIdeationShareByToken(first.record.shareToken);
    expect(loaded).not.toBeNull();
    expect(loaded?.treeSnapshot.mainNiche).toBe('Parenting & Keluarga Modern');
    expect(loaded?.treeSnapshot.values[0].pillars[0].generics[0].specificIdeas[0].title).toBe(
      'Cara tenang saat pasangan mulai emosi'
    );
  });
});
