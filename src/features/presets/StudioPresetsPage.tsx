import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Copy, Image as ImageIcon, Palette, Plus, Trash2, Type } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import {
  applyStudioPreset,
  deleteStudioPreset,
  listStudioPresets,
  loadStudioBrandKit,
  saveStudioPreset,
  type StudioBrandKit,
  type StudioSavedPreset,
} from '@/services/studio/carouselStudioEngine';
import { useToastStore } from '@/stores/useToastStore';

export default function StudioPresetsPage() {
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.pushToast);

  const [presets, setPresets] = useState<StudioSavedPreset[]>([]);
  const [activeKit, setActiveKit] = useState<StudioBrandKit | null>(null);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const reload = async () => {
    setLoading(true);
    try {
      const [list, kit] = await Promise.all([listStudioPresets(), loadStudioBrandKit()]);
      setPresets(list);
      setActiveKit(kit);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  const handleSaveCurrent = async () => {
    if (!activeKit) return;
    const label =
      newName.trim() ||
      activeKit.refStyleToken?.styleName ||
      activeKit.brandHandle.trim() ||
      `Preset ${presets.length + 1}`;
    setSaving(true);
    try {
      const created = await saveStudioPreset({ name: label, kit: activeKit });
      setPresets((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      setNewName('');
      pushToast({
        title: `Preset "${created.name}" disimpan`,
        description: 'Langsung bisa dipilih di Carousel Studio & Carousel Agent tanpa analisa ulang.',
        variant: 'success',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleApply = async (preset: StudioSavedPreset) => {
    await applyStudioPreset(preset);
    setActiveKit(preset.kit);
    pushToast({
      title: `Preset "${preset.name}" aktif`,
      description: 'Referensi, font, logo, dan handle sudah diterapkan ke Carousel Studio.',
      variant: 'success',
    });
    navigate('/');
  };

  const handleDuplicate = async (preset: StudioSavedPreset) => {
    const copy = await saveStudioPreset({
      name: `${preset.name} (Salinan)`,
      kit: preset.kit,
    });
    setPresets((prev) => [copy, ...prev]);
    pushToast({ title: 'Preset diduplikat', description: copy.name, variant: 'info' });
  };

  const handleDelete = async (preset: StudioSavedPreset) => {
    await deleteStudioPreset(preset.id);
    setPresets((prev) => prev.filter((p) => p.id !== preset.id));
    pushToast({ title: `Preset "${preset.name}" dihapus`, variant: 'info' });
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[var(--editorial-highlight)]">
            Studio Brand &amp; Style Library
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Presets
          </h1>
          <p className="max-w-2xl text-xs text-[var(--text-secondary)]">
            Simpan paket lengkap (referensi visual, hasil analisa style, font, logo/watermark, dan handle) jadi satu Preset — tinggal pilih saat generate di Carousel Studio atau Carousel Agent tanpa analisa ulang.
          </p>
        </div>

        <Button size="sm" variant="outline" onClick={() => navigate('/')}>
          Buka Carousel Studio
        </Button>
      </div>

      {/* Save Active Studio Kit Bar */}
      {activeKit ? (
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              {activeKit.watermark?.imageDataUrl ? (
                <img
                  src={activeKit.watermark.imageDataUrl}
                  alt="Logo aktif"
                  className="h-9 w-9 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] object-contain p-1"
                />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--editorial-highlight)]">
                  <Palette className="h-4 w-4" />
                </div>
              )}
              <div>
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Simpan Setup Studio Aktif Jadi Preset Baru
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Font: <strong className="text-[var(--text-secondary)]">{activeKit.headingFontFamily || 'Default'}</strong>
                  {activeKit.brandHandle ? ` · Handle: ${activeKit.brandHandle}` : ''}
                  {` · ${activeKit.refImages.length} referensi`}
                  {activeKit.refStyleToken ? ` · Style: ${activeKit.refStyleToken.styleName}` : ''}
                </p>
              </div>
            </div>
            {activeKit.refStyleToken ? <Badge tone="success">Style Clone Siap</Badge> : null}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nama preset (mis. Dark Foto Edukasi, Brand A...)"
              className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3.5 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
            />
            <Button
              size="sm"
              variant="primary"
              disabled={saving}
              onClick={() => void handleSaveCurrent()}
            >
              <Plus className="h-3.5 w-3.5" />
              {saving ? 'Menyimpan...' : 'Simpan Preset'}
            </Button>
          </div>
        </section>
      ) : null}

      {/* Saved Presets Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-56 animate-pulse rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/50"
            />
          ))}
        </div>
      ) : presets.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)]/60 py-14 text-center px-4">
          <Palette className="h-8 w-8 text-[var(--text-muted)]" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Belum ada Preset tersimpan
            </p>
            <p className="max-w-md text-xs text-[var(--text-secondary)]">
              Atur referensi visual, font, logo, atau handle di Carousel Studio lalu klik <strong>Simpan Preset</strong> di atas agar bisa langsung dipakai ulang kapan saja.
            </p>
          </div>
          <Button size="sm" variant="primary" onClick={() => navigate('/')}>
            Atur di Carousel Studio
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {presets.map((preset) => {
            const { kit } = preset;
            const style = kit.refStyleToken;
            const paletteColors = style
              ? [style.bgColor, style.surfaceColor, style.accentColor, style.textColor].filter(Boolean)
              : [];
            return (
              <article
                key={preset.id}
                className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] shadow-2xs"
              >
                {/* Visual preview strip */}
                <div className="relative h-32 w-full overflow-hidden border-b border-[var(--border-color)] bg-[var(--surface-secondary)]">
                  {kit.refImages.length > 0 ? (
                    <div className="grid h-full w-full grid-cols-3 gap-0.5">
                      {kit.refImages.slice(0, 3).map((src, idx) => (
                        <img
                          key={idx}
                          src={src}
                          alt={`Ref ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      ))}
                    </div>
                  ) : paletteColors.length > 0 ? (
                    <div className="flex h-full w-full">
                      {paletteColors.map((hex, idx) => (
                        <div key={idx} className="h-full flex-1" style={{ backgroundColor: hex }} />
                      ))}
                    </div>
                  ) : (
                    <div className="flex h-full w-full items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                      <ImageIcon className="h-4 w-4" />
                      <span>Tanpa screenshot referensi</span>
                    </div>
                  )}

                  {kit.watermark?.imageDataUrl ? (
                    <div className="absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)]/90 p-1 shadow-xs backdrop-blur-xs">
                      <img
                        src={kit.watermark.imageDataUrl}
                        alt="Logo"
                        className="h-full w-full object-contain"
                      />
                    </div>
                  ) : null}
                </div>

                {/* Details */}
                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="line-clamp-1 text-sm font-bold text-[var(--text-primary)]">
                        {preset.name}
                      </h2>
                      <Badge tone={style ? 'success' : 'neutral'} className="shrink-0">
                        {style ? 'Style Clone' : 'Default'}
                      </Badge>
                    </div>

                    <div className="space-y-1 text-[11px] text-[var(--text-secondary)]">
                      <p className="inline-flex items-center gap-1.5">
                        <Type className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
                        <span className="truncate">
                          {kit.headingFontFamily || 'Default'}
                          {kit.bodyFontFamily ? ` / ${kit.bodyFontFamily}` : ''}
                        </span>
                      </p>
                      <p className="truncate text-[var(--text-muted)]">
                        {style?.styleName ? `Gaya: ${style.styleName}` : 'Gaya standar Studio'}
                        {kit.brandHandle ? ` · ${kit.brandHandle}` : ''}
                        {kit.refImages.length > 0 ? ` · ${kit.refImages.length} ref` : ''}
                      </p>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <Button
                      size="xs"
                      variant="primary"
                      className="flex-1"
                      onClick={() => void handleApply(preset)}
                    >
                      <Check className="h-3 w-3" />
                      Pakai di Studio
                    </Button>
                    <button
                      type="button"
                      title="Duplikat preset"
                      onClick={() => void handleDuplicate(preset)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Hapus preset"
                      onClick={() => void handleDelete(preset)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--danger-color)] hover:bg-[var(--danger-soft)] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
