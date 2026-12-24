import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  Film,
  FolderPlus,
  FolderSync,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import {
  addFilesToVault,
  connectLocalFolderAndSync,
  createVaultFolder,
  deleteVaultItem,
  ensureDefaultVaultFolders,
  getConnectedDirHandle,
  importFromWebkitDirectoryInput,
  listVaultItems,
  moveVaultItemFolder,
  supportsDirectoryPicker,
  syncConnectedFolder,
  toggleVaultItemSelected,
} from '@/services/assets/assetVaultService';
import { useToastStore } from '@/stores/useToastStore';
import type { AssetVaultFolder, AssetVaultItem } from '@/types/assetVault';
import { cn } from '@/utils/cn';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AssetVaultPage() {
  const pushToast = useToastStore((s) => s.pushToast);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dirInputRef = useRef<HTMLInputElement | null>(null);

  const [folders, setFolders] = useState<AssetVaultFolder[]>([]);
  const [items, setItems] = useState<AssetVaultItem[]>([]);
  const [activeFolder, setActiveFolder] = useState<string>('ALL');
  const [kindFilter, setKindFilter] = useState<'all' | 'image' | 'video'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [connectedFolderLabel, setConnectedFolderLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [dirs, media, handleRec] = await Promise.all([
        ensureDefaultVaultFolders(),
        listVaultItems(),
        getConnectedDirHandle(),
      ]);
      setFolders(dirs);
      setItems(media);
      setConnectedFolderLabel(handleRec?.folderLabel || null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (activeFolder !== 'ALL' && item.folderName !== activeFolder) return false;
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.folderName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, activeFolder, kindFilter, searchQuery]);

  const selectedCount = useMemo(() => items.filter((i) => i.selected && i.kind === 'image').length, [items]);

  const handleUploadFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setBusy(true);
    try {
      const targetFolder = activeFolder === 'ALL' ? 'Umum' : activeFolder;
      const added = await addFilesToVault(files, targetFolder);
      pushToast({
        title: `${added.length} aset ditambahkan`,
        description: `Tersimpan lokal di folder "${targetFolder}" (HEIC otomatis dikonversi ke JPEG).`,
        variant: 'success',
      });
      await reload();
    } catch (err) {
      pushToast({
        title: 'Gagal mengunggah aset',
        description: err instanceof Error ? err.message : 'Coba file lain.',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConnectFolder = async () => {
    if (!supportsDirectoryPicker()) {
      dirInputRef.current?.click();
      return;
    }
    setBusy(true);
    try {
      const res = await connectLocalFolderAndSync();
      pushToast({
        title: `Folder "${res.folderLabel}" terhubung`,
        description: `${res.addedCount} file baru disinkronkan ke Asset Vault lokal.`,
        variant: 'success',
      });
      await reload();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      pushToast({
        title: 'Gagal menghubungkan folder',
        description: err instanceof Error ? err.message : 'Gunakan tombol pilih folder fallback.',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSyncFolder = async () => {
    setBusy(true);
    try {
      const res = await syncConnectedFolder();
      pushToast({
        title: 'Folder disinkronkan',
        description: `${res.addedCount} file baru ditemukan dari "${res.folderLabel}".`,
        variant: 'success',
      });
      await reload();
    } catch (err) {
      pushToast({
        title: 'Gagal sync ulang folder',
        description: err instanceof Error ? err.message : 'Hubungkan ulang folder lokal.',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleWebkitDirChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    setBusy(true);
    try {
      const count = await importFromWebkitDirectoryInput(list);
      pushToast({
        title: `${count} file folder berhasil diimpor`,
        description: 'Subfolder otomatis dipetakan menjadi kategori Asset Vault.',
        variant: 'success',
      });
      await reload();
    } finally {
      e.target.value = '';
      setBusy(false);
    }
  };

  const handleCreateFolder = async () => {
    const clean = newFolderName.trim();
    if (!clean) return;
    await createVaultFolder(clean);
    setNewFolderName('');
    setShowNewFolder(false);
    setActiveFolder(clean);
    await reload();
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 px-4 py-6 sm:px-6">
      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.webp,.gif,.avif,.heic,.heif,.mp4,.mov,.webm,image/*,video/*"
        className="hidden"
        onChange={(e) => void handleUploadFiles(e)}
      />
      <input
        ref={dirInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={(e) => void handleWebkitDirChange(e)}
      />

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold text-[var(--text-primary)]">
              Asset Vault &amp; Gallery Lokal
            </h1>
            <Badge tone="success">
              <HardDrive className="mr-1 h-3 w-3" /> 100% IndexedDB Lokal
            </Badge>
            <Badge tone="neutral">{selectedCount} foto siap AI</Badge>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Simpan foto (termasuk HEIC iPhone) &amp; video langsung di perangkatmu. Subfolder otomatis terbaca menjadi kategori saat menghubungkan folder lokal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void handleConnectFolder()}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Hubungkan Folder Lokal
          </Button>
          {connectedFolderLabel ? (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void handleSyncFolder()}
            >
              <FolderSync className="h-3.5 w-3.5" />
              Sync Ulang ({connectedFolderLabel})
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="primary"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            Upload Foto / Video
          </Button>
        </div>
      </div>

      {/* Folder Pills + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveFolder('ALL')}
            className={cn(
              'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
              activeFolder === 'ALL'
                ? 'border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                : 'border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            Semua ({items.length})
          </button>
          {folders.map((folder) => {
            const count = items.filter((i) => i.folderName === folder.name).length;
            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => setActiveFolder(folder.name)}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  activeFolder === folder.name
                    ? 'border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                    : 'border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                )}
              >
                {folder.name} ({count})
              </button>
            );
          })}
          {showNewFolder ? (
            <div className="inline-flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-0.5">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleCreateFolder();
                }}
                placeholder="Nama folder..."
                className="w-28 bg-transparent px-1 text-xs text-[var(--text-primary)] outline-none"
                autoFocus
              />
              <button
                type="button"
                onClick={() => void handleCreateFolder()}
                className="rounded-full bg-[var(--accent-color)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-foreground)] cursor-pointer"
              >
                Tambah
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowNewFolder(true)}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--border-color)] px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:border-[var(--editorial-highlight)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Plus className="h-3 w-3" /> Folder Baru
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as 'all' | 'image' | 'video')}
            className="rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none"
          >
            <option value="all">Foto &amp; Video</option>
            <option value="image">Foto saja</option>
            <option value="video">Video saja</option>
          </select>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama file..."
              className="w-44 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
            />
          </div>
        </div>
      </div>

      {/* Media Grid */}
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] py-20 text-xs text-[var(--text-muted)]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Memuat Asset Vault lokal...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)]/70 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-muted)]">
            <ImageIcon className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Belum ada aset di folder ini
            </p>
            <p className="max-w-md text-xs text-[var(--text-muted)]">
              Unggah foto (.jpg, .png, .webp, .heic) atau video (.mp4, .mov, .webm), atau hubungkan folder lokal di komputer agar Carousel Studio &amp; Auto Pilot langsung memilih aset terbaikmu.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className={cn(
                'group relative overflow-hidden rounded-2xl border bg-[var(--surface-primary)] transition-all',
                item.selected
                  ? 'border-[var(--editorial-highlight)] shadow-xs'
                  : 'border-[var(--border-color)]'
              )}
            >
              <div className="relative aspect-[4/5] w-full overflow-hidden bg-[var(--surface-secondary)]">
                {item.aiThumbDataUrl ? (
                  <img
                    src={item.aiThumbDataUrl}
                    alt={item.name}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
                    {item.kind === 'video' ? <Film className="h-8 w-8" /> : <ImageIcon className="h-8 w-8" />}
                  </div>
                )}

                {/* Select for AI Checkbox */}
                <button
                  type="button"
                  onClick={() => {
                    void toggleVaultItemSelected(item.id, !item.selected).then(() =>
                      setItems((prev) =>
                        prev.map((x) => (x.id === item.id ? { ...x, selected: !item.selected } : x))
                      )
                    );
                  }}
                  title={item.selected ? 'Dipakai AI (klik untuk matikan)' : 'Aktifkan agar bisa dipilih AI'}
                  className={cn(
                    'absolute left-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-full border transition-colors cursor-pointer',
                    item.selected
                      ? 'border-[var(--editorial-highlight)] bg-[var(--editorial-highlight)] text-white'
                      : 'border-white/70 bg-black/40 text-transparent hover:border-white'
                  )}
                >
                  <Check className="h-3.5 w-3.5" />
                </button>

                {item.kind === 'video' ? (
                  <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white">
                    <Film className="h-3 w-3" />
                    {item.durationSec ? `${item.durationSec}s` : 'VIDEO'}
                  </span>
                ) : null}

                <button
                  type="button"
                  onClick={() => {
                    void deleteVaultItem(item.id).then(() =>
                      setItems((prev) => prev.filter((x) => x.id !== item.id))
                    );
                  }}
                  title="Hapus aset"
                  className="absolute bottom-2 right-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition-opacity hover:bg-[var(--danger-color)] group-hover:opacity-100 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-1.5 p-2.5 text-[11px]">
                <p className="truncate font-medium text-[var(--text-primary)]" title={item.name}>
                  {item.name}
                </p>
                <div className="flex items-center justify-between gap-1">
                  <select
                    value={item.folderName}
                    onChange={(e) => {
                      const nextFolder = e.target.value;
                      void moveVaultItemFolder(item.id, nextFolder).then(() =>
                        setItems((prev) =>
                          prev.map((x) => (x.id === item.id ? { ...x, folderName: nextFolder } : x))
                        )
                      );
                    }}
                    className="max-w-[110px] truncate rounded-md border border-[var(--border-color)] bg-[var(--surface-secondary)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] outline-none"
                  >
                    {folders.map((f) => (
                      <option key={f.id} value={f.name}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    {formatBytes(item.fileSize)}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
