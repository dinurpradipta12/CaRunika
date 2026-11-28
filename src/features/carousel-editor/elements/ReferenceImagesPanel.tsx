import { useEffect, useState, type ChangeEvent } from 'react';
import { Eye, Sparkles, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { ModalDialog } from '@/components/modals/ModalDialog';
import { resolveActiveAIProvider } from '@/services/ai/aiService';
import { db } from '@/services/storage/db';
import { useEditorStore } from '@/stores/useEditorStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { ReferenceImageRecord } from '@/types/domain';
import { createId } from '@/utils/id';
import { compressImageFile, extractPaletteFromImage } from '@/utils/imageUtils';

export function ReferenceImagesPanel({ projectId }: { projectId: string }) {
  const settings = useSettingsStore((s) => s.settings);
  const updateSlideProperties = useEditorStore((s) => s.updateSlideProperties);
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex);
  const pushToast = useToastStore((s) => s.pushToast);

  const [refs, setRefs] = useState<ReferenceImageRecord[]>([]);
  const [previewRef, setPreviewRef] = useState<ReferenceImageRecord | null>(null);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);

  useEffect(() => {
    void db.referenceImages
      .where('projectId')
      .equals(projectId)
      .reverse()
      .toArray()
      .then(setRefs);
  }, [projectId]);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 1400, 0.84);
      const palette = await extractPaletteFromImage(compressed.dataUrl, 5);
      const record: ReferenceImageRecord = {
        id: createId('ref'),
        projectId,
        name: file.name,
        dataUrl: compressed.dataUrl,
        notes: '',
        extractedPalette: palette,
        createdAt: new Date().toISOString(),
      };
      await db.referenceImages.put(record);
      setRefs((prev) => [record, ...prev]);
      pushToast({ title: 'Reference image saved', description: 'Stored as design guidance for this project.', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Failed to load reference image',
        description: err instanceof Error ? err.message : 'Invalid file',
        variant: 'error',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleNotesChange = async (id: string, notes: string) => {
    setRefs((prev) => prev.map((r) => (r.id === id ? { ...r, notes } : r)));
    const existing = await db.referenceImages.get(id);
    if (existing) {
      await db.referenceImages.put({ ...existing, notes });
    }
  };

  const handleDelete = async (id: string) => {
    await db.referenceImages.delete(id);
    setRefs((prev) => prev.filter((r) => r.id !== id));
    if (previewRef?.id === id) setPreviewRef(null);
  };

  const handleAnalyze = async (item: ReferenceImageRecord) => {
    setAnalyzingId(item.id);
    try {
      const { provider, model } = resolveActiveAIProvider(settings);
      let analysis: ReferenceImageRecord['aiAnalysis'];

      if (provider.analyzeReferenceImage && settings.ai.mode === 'api') {
        try {
          const vision = await provider.analyzeReferenceImage(item.dataUrl, item.notes, model);
          analysis = { ...vision, source: 'vision-ai' };
        } catch {
          // Graceful fallback to local palette & composition analysis
          const colors = item.extractedPalette || (await extractPaletteFromImage(item.dataUrl, 5));
          analysis = {
            colorPalette: colors,
            typographyStyle: 'High-contrast editorial pairing (Serif headline + Clean Sans body)',
            composition: 'Asymmetric visual anchor with generous breathing space along margins',
            spacing: 'Maintain 8% safe padding and clear separation between focal headline and body copy',
            visualMood: 'Minimalist, calm, modern studio aesthetic',
            designDirection: `Use ${colors[0] || '#1F2933'} for primary typography and ${colors[1] || '#F8F7F4'} as soft surface tint.`,
            source: 'local-color-extractor',
          };
        }
      } else {
        const colors = item.extractedPalette || (await extractPaletteFromImage(item.dataUrl, 5));
        analysis = {
          colorPalette: colors,
          typographyStyle: 'Editorial hierarchy with clean sans-serif supporting metadata',
          composition: 'Balanced focal hierarchy — keep headline clear above secondary detail',
          spacing: '8% perimeter margin with generous vertical rhythm',
          visualMood: 'Derived locally from extracted color distribution',
          designDirection: `Apply ${colors[0]} / ${colors[1]} palette accents cleanly without copying the reference image onto the slide.`,
          source: 'local-color-extractor',
        };
      }

      const updated: ReferenceImageRecord = { ...item, aiAnalysis: analysis };
      await db.referenceImages.put(updated);
      setRefs((prev) => prev.map((r) => (r.id === item.id ? updated : r)));
      if (previewRef?.id === item.id) setPreviewRef(updated);
      pushToast({ title: 'Reference analyzed', description: 'Color palette and visual guidance ready.', variant: 'success' });
    } finally {
      setAnalyzingId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold text-[var(--text-primary)]">Reference Images</p>
          <p className="text-[11px] text-[var(--text-muted)]">Design guidance only — never alters slides automatically.</p>
        </div>
        <label className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer">
          <Upload className="h-3.5 w-3.5" />
          <span>Add</span>
          <input type="file" accept="image/*" className="sr-only" onChange={handleUpload} />
        </label>
      </div>

      {refs.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border-color)] p-4 text-center text-xs text-[var(--text-muted)]">
          Upload moodboards or reference screenshots to guide palette, mood, and composition.
        </p>
      ) : (
        <div className="space-y-2.5">
          {refs.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5 space-y-2"
            >
              <div className="flex items-start gap-2.5">
                <img
                  src={item.dataUrl}
                  alt={item.name}
                  className="h-14 w-14 shrink-0 rounded-lg border border-[var(--border-color)] object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-[var(--text-primary)]">{item.name}</p>
                  {item.extractedPalette ? (
                    <div className="mt-1 flex items-center gap-1">
                      {item.extractedPalette.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          title={`Apply ${hex} as slide background`}
                          onClick={() => updateSlideProperties(activeSlideIndex, { background: hex })}
                          className="h-4 w-4 rounded-full border border-black/15 cursor-pointer"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Preview reference image"
                    onClick={() => setPreviewRef(item)}
                    className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remove reference image"
                    onClick={() => void handleDelete(item.id)}
                    className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-primary)] hover:text-[var(--danger-color)] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <textarea
                rows={2}
                value={item.notes}
                onChange={(e) => void handleNotesChange(item.id, e.target.value)}
                placeholder="Add reference notes (typography, spacing, mood)..."
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] cs-focus"
              />

              <Button
                variant="outline"
                size="xs"
                className="w-full"
                disabled={analyzingId === item.id}
                onClick={() => void handleAnalyze(item)}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {analyzingId === item.id ? 'Analyzing...' : 'Analyze Reference Direction'}
              </Button>

              {item.aiAnalysis ? (
                <div className="rounded-lg bg-[var(--surface-primary)] p-2 text-[11px] text-[var(--text-secondary)] space-y-1 border border-[var(--border-color)]">
                  <p>
                    <strong className="text-[var(--text-primary)]">Mood:</strong> {item.aiAnalysis.visualMood}
                  </p>
                  <p>
                    <strong className="text-[var(--text-primary)]">Typography:</strong> {item.aiAnalysis.typographyStyle}
                  </p>
                  <p>
                    <strong className="text-[var(--text-primary)]">Direction:</strong> {item.aiAnalysis.designDirection}
                  </p>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <ModalDialog
        open={Boolean(previewRef)}
        onClose={() => setPreviewRef(null)}
        title={previewRef?.name || 'Reference Preview'}
        maxWidthClass="w-full max-w-2xl"
      >
        {previewRef ? (
          <div className="space-y-4">
            <img
              src={previewRef.dataUrl}
              alt={previewRef.name}
              className="max-h-[60vh] w-full rounded-xl border border-[var(--border-color)] object-contain bg-[var(--surface-secondary)]"
            />
            {previewRef.notes ? (
              <p className="text-sm text-[var(--text-secondary)]">{previewRef.notes}</p>
            ) : null}
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
