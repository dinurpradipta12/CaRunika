import { useEffect, useState, type ChangeEvent } from 'react';
import { Check, Laptop, Pencil, Trash2, Upload } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { FONT_PAIRING_PRESETS } from '@/constants/fonts';
import {
  deleteCustomFont,
  getAllAvailableFonts,
  renameCustomFont,
  uploadCustomFontFile,
} from '@/services/fonts/fontService';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { FontRecord } from '@/types/domain';

export function FontManagerPanel() {
  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const pushToast = useToastStore((s) => s.pushToast);

  const [fonts, setFonts] = useState<FontRecord[]>([]);
  const [includeSystem, setIncludeSystem] = useState(false);
  const [previewText, setPreviewText] = useState('Kejelasan visual membuat pesan lebih kuat — 123456');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [licenseInput, setLicenseInput] = useState('');

  const refresh = async (scanSystem = includeSystem) => {
    const list = await getAllAvailableFonts(scanSystem);
    setFonts(list);
  };

  useEffect(() => {
    void refresh(false);
  }, []);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const created = await uploadCustomFontFile(file, undefined, licenseInput);
      setLicenseInput('');
      await refresh(includeSystem);
      pushToast({
        title: `Font "${created.family}" uploaded`,
        description: 'Saved locally in IndexedDB and ready across sessions.',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Font upload failed',
        description: err instanceof Error ? err.message : 'Unsupported font file',
        variant: 'error',
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Upload Custom Font (TTF, OTF, WOFF, WOFF2)
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Stored inside IndexedDB so custom fonts stay available whenever you reopen your projects. Respect font licensing terms.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setIncludeSystem(true);
                void refresh(true);
                pushToast({ title: 'Scanned installed system fonts', variant: 'info' });
              }}
            >
              <Laptop className="h-3.5 w-3.5" />
              Scan Local Fonts
            </Button>
            <label className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-3 text-xs font-medium text-[var(--accent-foreground)] cursor-pointer hover:bg-[var(--accent-hover)]">
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Font</span>
              <input
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                className="sr-only"
                onChange={handleUpload}
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input
            type="text"
            value={previewText}
            onChange={(e) => setPreviewText(e.target.value)}
            placeholder="Live font preview text..."
            aria-label="Font preview sample text"
            className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
          />
          <input
            type="text"
            value={licenseInput}
            onChange={(e) => setLicenseInput(e.target.value)}
            placeholder="Optional license note (e.g. Commercial OTF License)..."
            aria-label="Font license note"
            className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
          />
        </div>
      </div>

      {/* Font Pairing Presets */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Quick Font Pairings
        </h3>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {FONT_PAIRING_PRESETS.map((pair) => {
            const active =
              settings.typography.defaultHeadingFont === pair.headingFont &&
              settings.typography.defaultBodyFont === pair.bodyFont;
            return (
              <button
                key={pair.id}
                type="button"
                onClick={() =>
                  void updateSettings({
                    typography: {
                      ...settings.typography,
                      defaultHeadingFont: pair.headingFont,
                      defaultBodyFont: pair.bodyFont,
                    },
                  })
                }
                className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--accent-color)] bg-[var(--accent-soft)]/50'
                    : 'border-[var(--border-color)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-elevated)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">{pair.name}</span>
                  {active ? <Check className="h-3.5 w-3.5 text-[var(--accent-color)]" /> : null}
                </div>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  {pair.headingFont} + {pair.bodyFont}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Font Library List */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Font Library ({fonts.length})
        </h3>
        <div className="space-y-2">
          {fonts.map((font) => {
            const isHeading = settings.typography.defaultHeadingFont === font.family;
            const isBody = settings.typography.defaultBodyFont === font.family;
            const isDefault = settings.typography.defaultFont === font.family;
            return (
              <div
                key={font.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3.5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {renamingId === font.id ? (
                      <input
                        type="text"
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={async () => {
                          await renameCustomFont(font.id, renameDraft);
                          setRenamingId(null);
                          await refresh(includeSystem);
                        }}
                        onKeyDown={async (e) => {
                          if (e.key === 'Enter') {
                            await renameCustomFont(font.id, renameDraft);
                            setRenamingId(null);
                            await refresh(includeSystem);
                          }
                        }}
                        className="rounded border border-[var(--accent-color)] bg-[var(--input-background)] px-2 py-0.5 text-xs"
                      />
                    ) : (
                      <span className="text-xs font-semibold text-[var(--text-primary)]">{font.name}</span>
                    )}
                    <Badge tone="neutral">{font.category}</Badge>
                    <Badge tone="neutral">{font.format.toUpperCase()}</Badge>
                    {isHeading ? <Badge tone="accent">Heading</Badge> : null}
                    {isBody ? <Badge tone="accent">Body</Badge> : null}
                    {isDefault ? <Badge tone="success">Default</Badge> : null}
                  </div>
                  <p
                    className="truncate text-base text-[var(--text-primary)]"
                    style={{ fontFamily: `"${font.family}", sans-serif` }}
                  >
                    {previewText}
                  </p>
                  {font.licenseNote ? (
                    <p className="text-[10px] text-[var(--text-muted)]">{font.licenseNote}</p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    size="xs"
                    variant={isHeading ? 'primary' : 'outline'}
                    onClick={() =>
                      void updateSettings({
                        typography: { ...settings.typography, defaultHeadingFont: font.family },
                      })
                    }
                  >
                    Set Heading
                  </Button>
                  <Button
                    size="xs"
                    variant={isBody ? 'primary' : 'outline'}
                    onClick={() =>
                      void updateSettings({
                        typography: { ...settings.typography, defaultBodyFont: font.family },
                      })
                    }
                  >
                    Set Body
                  </Button>
                  <Button
                    size="xs"
                    variant={isDefault ? 'primary' : 'outline'}
                    onClick={() =>
                      void updateSettings({
                        typography: { ...settings.typography, defaultFont: font.family },
                      })
                    }
                  >
                    Set Default
                  </Button>

                  {font.category === 'Uploaded' ? (
                    <>
                      <button
                        type="button"
                        aria-label={`Rename ${font.name}`}
                        onClick={() => {
                          setRenamingId(font.id);
                          setRenameDraft(font.name);
                        }}
                        className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${font.name}`}
                        onClick={async () => {
                          await deleteCustomFont(font.id);
                          await refresh(includeSystem);
                          pushToast({ title: 'Font removed', variant: 'info' });
                        }}
                        className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--danger-color)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
