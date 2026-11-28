import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '@/types/project';

const saveAsMock = vi.fn();

vi.mock('file-saver', () => ({
  saveAs: (...args: unknown[]) => saveAsMock(...args),
}));

const { exportProjectToPptx } = await import('@/services/export/pptxExporter');

function createMockProject(): Project {
  const now = new Date().toISOString();
  return {
    id: 'proj-pptx-1',
    title: 'Canva Export Deck',
    description: 'Deck untuk verifikasi export PPTX editable',
    aspectRatio: '4:5',
    width: 1080,
    height: 1350,
    platform: 'instagram',
    themeStyle: 'minimalis-manrope',
    templateId: 'minimalis-manrope',
    brandId: null,
    status: 'draft',
    tags: [],
    createdAt: now,
    updatedAt: now,
    syncStatus: 'local-only',
    caption: '',
    hashtags: [],
    slides: [
      {
        id: 'slide-1',
        type: 'cover',
        layout: 'editorial-cover',
        headline: 'Judul Cover Carousel',
        body: 'Isi paragraf yang tetap bisa diedit di Canva.',
        supportingText: '@dinur',
        background: '#FAF8F5',
        elements: [
          {
            id: 'el-rect-1',
            type: 'rect',
            name: 'Accent Card',
            x: 72,
            y: 120,
            width: 936,
            height: 400,
            rotation: 0,
            opacity: 0.9,
            zIndex: 1,
            locked: false,
            hidden: false,
            fill: '#E2E8F0',
            stroke: '#94A3B8',
            strokeWidth: 2,
            borderRadius: 24,
          },
          {
            id: 'el-circle-1',
            type: 'circle',
            name: 'Dot',
            x: 100,
            y: 150,
            width: 48,
            height: 48,
            rotation: 0,
            opacity: 1,
            zIndex: 2,
            locked: false,
            hidden: false,
            fill: 'rgba(16, 185, 129, 0.8)',
            stroke: '',
            strokeWidth: 0,
            borderRadius: 999,
          },
          {
            id: 'el-line-1',
            type: 'divider',
            name: 'Divider',
            x: 72,
            y: 560,
            width: 300,
            height: 4,
            rotation: 0,
            opacity: 1,
            zIndex: 3,
            locked: false,
            hidden: false,
            fill: '#0F172A',
            stroke: '#0F172A',
            strokeWidth: 2,
            borderRadius: 0,
          },
          {
            id: 'el-text-1',
            type: 'heading',
            name: 'Headline',
            x: 80,
            y: 600,
            width: 900,
            height: 180,
            rotation: 0,
            opacity: 1,
            zIndex: 4,
            locked: false,
            hidden: false,
            text: 'Judul Cover Carousel',
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 64,
            fontWeight: 700,
            italic: false,
            underline: false,
            textAlign: 'left',
            lineHeight: 1.2,
            letterSpacing: 0,
            color: '#111827',
            textTransform: 'none',
          },
        ],
      },
    ],
  };
}

describe('Editable PPTX Exporter for Canva', () => {
  beforeEach(() => {
    saveAsMock.mockReset();
  });

  it('builds a valid .pptx Blob with editable layers and invokes saveAs', async () => {
    const project = createMockProject();
    const progressMessages: string[] = [];

    const result = await exportProjectToPptx(project, {
      onProgress: (p) => progressMessages.push(p.message),
    });

    expect(result.success).toBe(true);
    expect(result.completedIndices).toEqual([0]);
    expect(result.failedSlides).toEqual([]);
    expect(result.outputFilename).toBe('canva-export-deck-canva-editable.pptx');

    expect(saveAsMock).toHaveBeenCalledTimes(1);
    const [blob, filename] = saveAsMock.mock.calls[0] as [Blob, string];
    expect(filename).toBe('canva-export-deck-canva-editable.pptx');
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBeGreaterThan(1000);
    expect(progressMessages.length).toBeGreaterThanOrEqual(2);
  });
});
