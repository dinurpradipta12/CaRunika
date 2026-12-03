import { useEffect, useState, type ChangeEvent } from 'react';
import { Check, Copy, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { ModalDialog } from '@/components/modals/ModalDialog';
import { BUILT_IN_TEMPLATES } from '@/constants/templates';
import { getAllAvailableFonts } from '@/services/fonts/fontService';
import { FREE_TIER_LIMITS } from '@/services/monetization/monetizationService';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useCustomThemesStore } from '@/stores/useCustomThemesStore';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useToastStore } from '@/stores/useToastStore';
import type { Brand, FontRecord } from '@/types/domain';
import { cn } from '@/utils/cn';
import { compressImageFile } from '@/utils/imageUtils';

function parseTagList(raw: string): string[] {
  return raw
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function BrandWorkspacePage() {
  const brands = useBrandsStore((s) => s.brands);
  const activeBrandId = useBrandsStore((s) => s.activeBrandId);
  const customThemes = useCustomThemesStore((s) => s.customThemes);
  const loadCustomThemes = useCustomThemesStore((s) => s.loadCustomThemes);
  const isFreeRestricted = useMonetizationStore((s) => s.isFreeRestricted());
  const loadBrands = useBrandsStore((s) => s.loadBrands);
  const setActiveBrandId = useBrandsStore((s) => s.setActiveBrandId);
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
  const [handle, setHandle] = useState('');
  const [niche, setNiche] = useState('');
  const [footerText, setFooterText] = useState('');
  const [defaultTemplateId, setDefaultTemplateId] = useState<string>('');
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(undefined);
  const [primaryColor, setPrimaryColor] = useState('#1F2933');
  const [secondaryColor, setSecondaryColor] = useState('#F8F7F4');
  const [accentColor, setAccentColor] = useState('#2F5D50');
  const [headingFont, setHeadingFont] = useState('Playfair Display');
  const [bodyFont, setBodyFont] = useState('Plus Jakarta Sans');
  const [toneOfVoice, setToneOfVoice] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [productsInput, setProductsInput] = useState('');
  const [pillarsInput, setPillarsInput] = useState('');
  const [forbiddenInput, setForbiddenInput] = useState('');
  const [description, setDescription] = useState('');
  const [visualGuidelines, setVisualGuidelines] = useState('');
  const [customWritingStyle, setCustomWritingStyle] = useState('');

  useEffect(() => {
    void loadBrands();
    void loadCustomThemes();
    void getAllAvailableFonts(false).then(setFonts);
  }, [loadBrands, loadCustomThemes]);

  const openEditor = (brand?: Brand) => {
    setEditingBrand(brand || null);
    setName(brand?.name || '');
    setHandle(brand?.handle || '');
    setNiche(brand?.niche || '');
    setFooterText(brand?.footerText || '');
    setDefaultTemplateId(brand?.defaultTemplateId || '');
    setLogoDataUrl(brand?.logoDataUrl);
    setPrimaryColor(brand?.primaryColor || '#1F2933');
    setSecondaryColor(brand?.secondaryColor || '#F8F7F4');
    setAccentColor(brand?.accentColor || '#2F5D50');
    setHeadingFont(brand?.headingFont || 'Playfair Display');
    setBodyFont(brand?.bodyFont || 'Plus Jakarta Sans');
    setToneOfVoice(brand?.toneOfVoice || 'Hangat, lugas, edukatif, anti klise');
    setTargetAudience(brand?.targetAudience || 'Founders, UMKM, & profesional muda');
    setProductsInput((brand?.products || []).join(', '));
    setPillarsInput((brand?.contentPillars || []).join(', '));
    setForbiddenInput((brand?.forbiddenWords || []).join(', '));
    setDescription(brand?.description || '');
    setVisualGuidelines(brand?.visualGuidelines || '');
    setCustomWritingStyle(brand?.customWritingStyle || '');
    setModalOpen(true);
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressImageFile(file, 480, 0.85);
    setLogoDataUrl(compressed.dataUrl);
    e.target.value = '';
  };

  const handleSave = async () => {
    if (!name.trim()) return;
    const payload = {
      name: name.trim(),
      handle: handle.trim() || undefined,
      niche: niche.trim() || undefined,
      footerText: footerText.trim() || undefined,
      defaultTemplateId: defaultTemplateId || undefined,
      logoDataUrl,
      primaryColor,
      secondaryColor,
      accentColor,
      headingFont,
      bodyFont,
      toneOfVoice: toneOfVoice.trim() || 'Calm, confident, educational',
      targetAudience: targetAudience.trim() || 'Founders, marketers, and creators',
      products: parseTagList(productsInput),
      contentPillars: parseTagList(pillarsInput),
      forbiddenWords: parseTagList(forbiddenInput),
      description: description.trim(),
      visualGuidelines: visualGuidelines.trim(),
      customWritingStyle: customWritingStyle.trim() || undefined,
    };
    if (editingBrand) {
      await updateBrand(editingBrand.id, payload);
      pushToast({ title: `Brand Vault "${payload.name}" diperbarui`, variant: 'success' });
    } else {
      const mon = useMonetizationStore.getState();
      if (mon.isFreeRestricted() && brands.length >= FREE_TIER_LIMITS.maxBrandWorkspaces) {
        mon.guardProFeature('multi_brand_switcher');
        return;
      }
      const created = await createBrand(payload);
      setActiveBrandId(created.id);
      pushToast({
        title: `Brand "${payload.name}" dibuat & langsung diaktifkan`,
        variant: 'success',
      });
    }
    setModalOpen(false);
  };

  const activeBrand = brands.find((b) => b.id === activeBrandId) || null;

  return (
    <div className="w-full space-y-5 px-2 py-4 sm:px-3">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--editorial-highlight)]">
            Brand Voice Vault
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Multi-Brand Workspace
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)]">
            Simpan katalog produk, tone of voice, kata pantangan, tema carousel default, dan footer per akun/klien agar Cozel Assistant langsung menyesuaikan saat kamu berpindah brand.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeBrand ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setActiveBrandId(null);
                pushToast({ title: 'Kembali ke mode Personal Workspace', variant: 'info' });
              }}
            >
              <span>Aktif: {activeBrand.name} (Reset ke Personal)</span>
            </Button>
          ) : (
            <Badge tone="neutral">Mode aktif: Personal Workspace</Badge>
          )}
          <Button size="sm" variant="primary" onClick={() => openEditor()}>
            <Plus className="h-4 w-4" />
            <span>Brand Baru</span>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {brands.map((brand) => {
          const isActive = brand.id === activeBrandId;
          const defaultTpl =
            customThemes.find((t) => t.id === brand.defaultTemplateId) ||
            BUILT_IN_TEMPLATES.find((t) => t.id === brand.defaultTemplateId);

          return (
            <article
              key={brand.id}
              className={cn(
                'flex flex-col justify-between space-y-4 rounded-2xl border bg-[var(--surface-primary)] p-4 transition-all',
                isActive
                  ? 'border-[var(--editorial-highlight)] ring-2 ring-[var(--editorial-highlight)]/20 shadow-sm'
                  : 'border-[var(--border-color)]'
              )}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    {brand.logoDataUrl ? (
                      <img
                        src={brand.logoDataUrl}
                        alt={brand.name}
                        className="h-10 w-10 shrink-0 rounded-xl border border-[var(--border-color)] bg-white object-contain p-1"
                      />
                    ) : (
                      <div
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
                        style={{ backgroundColor: brand.accentColor }}
                      >
                        {brand.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-bold text-[var(--text-primary)]">
                        {brand.name}
                      </h2>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {brand.handle ? `${brand.handle} • ` : ''}
                        {brand.niche || brand.targetAudience}
                      </p>
                    </div>
                  </div>
                  {isActive ? <Badge tone="success">Aktif</Badge> : null}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {[brand.primaryColor, brand.secondaryColor, brand.accentColor].map((hex, i) => (
                    <div
                      key={`${hex}-${i}`}
                      className="flex items-center gap-1 rounded-lg border border-[var(--border-color)] px-2 py-0.5 text-[11px]"
                    >
                      <span
                        className="h-3 w-3 rounded-full border border-black/15"
                        style={{ backgroundColor: hex }}
                      />
                      <span>{hex}</span>
                    </div>
                  ))}
                  {defaultTpl ? (
                    <span className="rounded-lg bg-[var(--surface-secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                      Tema: {defaultTpl.name}
                    </span>
                  ) : null}
                </div>

                <div className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                  <p>
                    <strong>Voice:</strong> {brand.toneOfVoice}
                  </p>
                  {brand.products && brand.products.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1">
                      <strong className="mr-1">Produk:</strong>
                      {brand.products.slice(0, 3).map((prod) => (
                        <span
                          key={prod}
                          className="rounded-full bg-[var(--surface-secondary)] px-2 py-0.5 text-[11px]"
                        >
                          {prod}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {brand.forbiddenWords && brand.forbiddenWords.length > 0 ? (
                    <p className="text-[11px] text-[var(--danger-color)]">
                      <strong>Pantangan:</strong> {brand.forbiddenWords.join(', ')}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3">
                <div className="flex items-center gap-1.5">
                  <Button
                    size="xs"
                    variant={isActive ? 'primary' : 'outline'}
                    onClick={() => {
                      if (isActive) {
                        setActiveBrandId(null);
                      } else {
                        setActiveBrandId(brand.id);
                        pushToast({
                          title: `Brand "${brand.name}" diaktifkan`,
                          description: 'Create Hub & AI Assistant sekarang memakai voice brand ini.',
                          variant: 'success',
                        });
                      }
                    }}
                  >
                    {isActive ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Sedang Aktif</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3 w-3" />
                        <span>Aktifkan Brand</span>
                      </>
                    )}
                  </Button>
                  <Button size="xs" variant="secondary" onClick={() => openEditor(brand)}>
                    Edit Vault
                  </Button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Duplikasi brand"
                    aria-label={`Duplicate ${brand.name}`}
                    onClick={() => void duplicateBrand(brand.id)}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Hapus brand"
                    aria-label={`Delete ${brand.name}`}
                    onClick={() => setDeleteTarget(brand)}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--danger-color)] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingBrand ? `Edit Brand Vault: ${editingBrand.name}` : 'Buat Brand & Voice Vault Baru'}
        maxWidthClass="w-full max-w-3xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button variant="primary" onClick={() => void handleSave()}>
              Simpan Brand Vault
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Nama Brand / Klien
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mis. Cozel Lab / Kopi Senja"
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            </label>

            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Handle Akun
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="@cozel.studio"
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            </label>

            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Niche Utama
              <input
                type="text"
                value={niche}
                onChange={(e) => setNiche(e.target.value)}
                placeholder="Mis. Skincare Lokal / SaaS UMKM"
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-xs text-[var(--text-secondary)]">
              Tema Carousel Default
              <select
                value={defaultTemplateId}
                onChange={(e) => setDefaultTemplateId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              >
                <option value="">Ikuti pilihan terakhir</option>
                {!isFreeRestricted && customThemes.length > 0 ? (
                  <optgroup label="My Themes (Privat)">
                    {customThemes.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name} ({tpl.fonts.heading})
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                <optgroup label="Tema Referensi Cozel">
                  {BUILT_IN_TEMPLATES.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.fonts.heading})
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>

            <label className="text-xs text-[var(--text-secondary)]">
              Teks Footer Slide Default
              <input
                type="text"
                value={footerText}
                onChange={(e) => setFooterText(e.target.value)}
                placeholder="@cozel.studio • Simpan & Bagikan"
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            </label>

            <div className="text-xs text-[var(--text-secondary)]">
              <span>Logo Brand (Lokal Browser)</span>
              <div className="mt-1 flex items-center gap-2">
                <label className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3 text-xs cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload Logo</span>
                  <input type="file" accept="image/*" className="sr-only" onChange={handleLogoUpload} />
                </label>
                {logoDataUrl ? (
                  <img src={logoDataUrl} alt="Logo preview" className="h-8 w-8 rounded border bg-white object-contain" />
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
                className="mt-1 block h-8 w-full rounded-lg border cursor-pointer"
              />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              Secondary Color
              <input
                type="color"
                value={secondaryColor}
                onChange={(e) => setSecondaryColor(e.target.value)}
                className="mt-1 block h-8 w-full rounded-lg border cursor-pointer"
              />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              Accent Color
              <input
                type="color"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                className="mt-1 block h-8 w-full rounded-lg border cursor-pointer"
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
                placeholder="Mis. Santai aku-kamu, to-the-point, berbasis data"
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
              />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              Target Audiens
              <input
                type="text"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                placeholder="Mis. Owner F&B umur 24-38 tahun"
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-xs text-[var(--text-secondary)]">
              Produk / Jasa Nyata (pisahkan koma)
              <input
                type="text"
                value={productsInput}
                onChange={(e) => setProductsInput(e.target.value)}
                placeholder="Audit Akun, Kelola Bulanan, Workshop Tim"
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
              />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              Content Pillar Utama (pisahkan koma)
              <input
                type="text"
                value={pillarsInput}
                onChange={(e) => setPillarsInput(e.target.value)}
                placeholder="Edukasi Strategi, Bedah Kasus, Tips Harian"
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
              />
            </label>
          </div>

          <label className="block text-xs text-[var(--text-secondary)]">
            Kata Pantangan / Forbidden Words (pisahkan koma)
            <input
              type="text"
              value={forbiddenInput}
              onChange={(e) => setForbiddenInput(e.target.value)}
              placeholder="Mis. sejatinya, krusial, fundamental, klik link di bio"
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs text-[var(--text-secondary)]">
              Deskripsi Brand
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
              />
            </label>

            <label className="block text-xs text-[var(--text-secondary)]">
              Panduan Visual &amp; Editorial
              <textarea
                rows={2}
                value={visualGuidelines}
                onChange={(e) => setVisualGuidelines(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
              />
            </label>
          </div>

          <label className="block text-xs text-[var(--text-secondary)]">
            Aturan &amp; Gaya Penulisan Khusus Brand (Isolasi ChatGPT Project)
            <textarea
              rows={3}
              value={customWritingStyle}
              onChange={(e) => setCustomWritingStyle(e.target.value)}
              placeholder="Contoh: Gunakan sapaan 'Kak/Sobat', hindari bahasa formal, wajib tutup slide dengan pertanyaan terbuka."
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
            />
            <span className="mt-1 block text-[10.5px] text-[var(--text-muted)]">
              Aturan ini hanya berlaku saat brand ini aktif (aturan global Personal Workspace tidak akan bocor ke brand ini).
            </span>
          </label>
          <p className="text-[11px] text-[var(--text-muted)]">
            Catatan penyimpanan: Data teks Brand Voice Vault disinkronkan ringan sebagai JSON ke cloud, sedangkan file gambar logo hanya disimpan lokal di browser agar database tetap ringan.
          </p>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Hapus "${deleteTarget?.name}"?`}
        description="Project lama tetap mempertahankan brand snapshot-nya sehingga tampilan histori tidak berubah."
        confirmLabel="Hapus Brand"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            void deleteBrand(deleteTarget.id).then(() =>
              pushToast({ title: 'Brand dihapus', variant: 'info' })
            );
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
