import { useEffect, useState, type ChangeEvent } from 'react';
import { Copy, Plus, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { ModalDialog } from '@/components/modals/ModalDialog';
import { getAllAvailableFonts } from '@/services/fonts/fontService';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { Brand, FontRecord } from '@/types/domain';
import { compressImageFile } from '@/utils/imageUtils';

export default function BrandWorkspacePage() {
  const brands = useBrandsStore((s) => s.brands);
  const createBrand = useBrandsStore((s) => s.createBrand);
  const updateBrand = useBrandsStore((s) => s.updateBrand);
  const duplicateBrand = useBrandsStore((s) => s.duplicateBrand);
  const deleteBrand = useBrandsStore((s) => s.deleteBrand);
  const pushToast = useToastStore((s) => s.pushToast);

  const [fonts, setFonts] = useState<FontRecord[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Brand | null>(null);

  const [name, setName] = useState('');
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(undefined);
  const [primaryColor, setPrimaryColor] = useState('#1F2933');
  const [secondaryColor, setSecondaryColor] = useState('#F8F7F4');
  const [accentColor, setAccentColor] = useState('#2F5D50');
  const [headingFont, setHeadingFont] = useState('Playfair Display');
  const [bodyFont, setBodyFont] = useState('Plus Jakarta Sans');
  const [toneOfVoice, setToneOfVoice] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [description, setDescription] = useState('');
  const [visualGuidelines, setVisualGuidelines] = useState('');

  useEffect(() => {
    void getAllAvailableFonts(false).then(setFonts);
  }, []);

  const openEditor = (brand?: Brand) => {
    setEditingBrand(brand || null);
    setName(brand?.name || '');
    setLogoDataUrl(brand?.logoDataUrl);
    setPrimaryColor(brand?.primaryColor || '#1F2933');
    setSecondaryColor(brand?.secondaryColor || '#F8F7F4');
    setAccentColor(brand?.accentColor || '#2F5D50');
    setHeadingFont(brand?.headingFont || 'Playfair Display');
    setBodyFont(brand?.bodyFont || 'Plus Jakarta Sans');
    setToneOfVoice(brand?.toneOfVoice || 'Calm, confident, educational');
    setTargetAudience(brand?.targetAudience || 'Founders, marketers, and creators');
    setDescription(brand?.description || '');
    setVisualGuidelines(brand?.visualGuidelines || '');
    setModalOpen(true);
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressImageFile(file, 600, 0.9);
    setLogoDataUrl(compressed.dataUrl);
    e.target.value = '';
  };

  const handleSave = async () => {
    if (!name.trim()) return;
    const payload = {
      name: name.trim(),
      logoDataUrl,
      primaryColor,
      secondaryColor,
      accentColor,
      headingFont,
      bodyFont,
      toneOfVoice,
      targetAudience,
      description,
      visualGuidelines,
    };
    if (editingBrand) {
      await updateBrand(editingBrand.id, payload);
      pushToast({ title: `Updated "${payload.name}"`, variant: 'success' });
    } else {
      await createBrand(payload);
      pushToast({ title: `Created brand "${payload.name}"`, variant: 'success' });
    }
    setModalOpen(false);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)]">Brand Workspace</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Manage multiple brands with dedicated logos, color tokens, typography pairings, voice, and guidelines.
          </p>
        </div>
        <Button onClick={() => openEditor()}>
          <Plus className="h-4 w-4" />
          New Brand
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {brands.map((brand) => (
          <article
            key={brand.id}
            className="flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 space-y-4"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {brand.logoDataUrl ? (
                    <img
                      src={brand.logoDataUrl}
                      alt={brand.name}
                      className="h-10 w-10 rounded-lg border border-[var(--border-color)] object-contain bg-white p-1"
                    />
                  ) : (
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white"
                      style={{ backgroundColor: brand.accentColor }}
                    >
                      {brand.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-[var(--text-primary)]">{brand.name}</h2>
                    <p className="truncate text-xs text-[var(--text-muted)]">{brand.targetAudience}</p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {[brand.primaryColor, brand.secondaryColor, brand.accentColor].map((hex, i) => (
                  <div key={`${hex}-${i}`} className="flex items-center gap-1 rounded-lg border border-[var(--border-color)] px-2 py-1 text-[11px]">
                    <span className="h-3.5 w-3.5 rounded-full border border-black/15" style={{ backgroundColor: hex }} />
                    <span>{hex}</span>
                  </div>
                ))}
              </div>

              <div className="text-xs text-[var(--text-secondary)] space-y-1">
                <p><strong>Fonts:</strong> {brand.headingFont} / {brand.bodyFont}</p>
                <p><strong>Voice:</strong> {brand.toneOfVoice}</p>
                {brand.description ? <p className="line-clamp-2 text-[var(--text-muted)]">{brand.description}</p> : null}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[var(--border-color)] pt-3">
              <Button size="xs" variant="secondary" onClick={() => openEditor(brand)}>
                Edit Brand
              </Button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Duplicate brand"
                  aria-label={`Duplicate ${brand.name}`}
                  onClick={() => void duplicateBrand(brand.id)}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title="Delete brand"
                  aria-label={`Delete ${brand.name}`}
                  onClick={() => setDeleteTarget(brand)}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--danger-color)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingBrand ? `Edit Brand: ${editingBrand.name}` : 'Create New Brand'}
        maxWidthClass="w-full max-w-2xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void handleSave()}>Save Brand</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Brand Name
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Arune Editorial"
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </label>

            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Brand Logo
              <div className="mt-1 flex items-center gap-2">
                <label className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3 text-xs cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload Logo</span>
                  <input type="file" accept="image/*" className="sr-only" onChange={handleLogoUpload} />
                </label>
                {logoDataUrl ? (
                  <img src={logoDataUrl} alt="Logo preview" className="h-9 w-9 rounded border object-contain bg-white" />
                ) : null}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="text-xs text-[var(--text-secondary)]">
              Primary Color
              <input
                type="color"
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="mt-1 block h-9 w-full rounded-lg border cursor-pointer"
              />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              Secondary Color
              <input
                type="color"
                value={secondaryColor}
                onChange={(e) => setSecondaryColor(e.target.value)}
                className="mt-1 block h-9 w-full rounded-lg border cursor-pointer"
              />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              Accent Color
              <input
                type="color"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                className="mt-1 block h-9 w-full rounded-lg border cursor-pointer"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-xs text-[var(--text-secondary)]">
              Heading Font
              <select
                value={headingFont}
                onChange={(e) => setHeadingFont(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
              >
                {fonts.map((f) => (
                  <option key={f.id} value={f.family}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              Body Font
              <select
                value={bodyFont}
                onChange={(e) => setBodyFont(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
              >
                {fonts.map((f) => (
                  <option key={f.id} value={f.family}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-xs text-[var(--text-secondary)]">
              Tone of Voice
              <input
                type="text"
                value={toneOfVoice}
                onChange={(e) => setToneOfVoice(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
              />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              Target Audience
              <input
                type="text"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
              />
            </label>
          </div>

          <label className="block text-xs text-[var(--text-secondary)]">
            Brand Description
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
            />
          </label>

          <label className="block text-xs text-[var(--text-secondary)]">
            Visual Guidelines
            <textarea
              rows={2}
              value={visualGuidelines}
              onChange={(e) => setVisualGuidelines(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
            />
          </label>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name}"?`}
        description="Existing projects keep their saved brand snapshot so historical styling stays intact."
        confirmLabel="Delete Brand"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            void deleteBrand(deleteTarget.id).then(() =>
              pushToast({ title: 'Brand deleted', variant: 'info' })
            );
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
