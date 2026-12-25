import { getActiveScopeIds } from '@/services/ai/managedAiProxyClient';
import { db } from '@/services/storage/db';
import {
  DEFAULT_VAULT_FOLDERS,
  type AssetMediaKind,
  type AssetVaultDirHandleRecord,
  type AssetVaultFolder,
  type AssetVaultItem,
} from '@/types/assetVault';
import { createId } from '@/utils/id';

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|avif|heic|heif)$/i;
const HEIC_EXT_RE = /\.(heic|heif)$/i;
const VIDEO_EXT_RE = /\.(mp4|mov|webm)$/i;

export function isSupportedVaultFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime.startsWith('image/') || mime.startsWith('video/')) return true;
  return IMAGE_EXT_RE.test(file.name) || VIDEO_EXT_RE.test(file.name);
}

export function isVideoVaultFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime.startsWith('video/')) return true;
  return VIDEO_EXT_RE.test(file.name);
}

export function isHeicVaultFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  return mime === 'image/heic' || mime === 'image/heif' || HEIC_EXT_RE.test(file.name);
}

async function convertHeicToJpeg(file: File): Promise<Blob> {
  const mod = await import('heic2any');
  const converter = (mod.default || mod) as (opts: {
    blob: Blob;
    toType?: string;
    quality?: number;
  }) => Promise<Blob | Blob[]>;
  const result = await converter({ blob: file, toType: 'image/jpeg', quality: 0.9 });
  return Array.isArray(result) ? result[0] : result;
}

async function createImageThumbnail(blob: Blob, maxEdge = 600): Promise<{
  aiThumbDataUrl: string;
  width: number;
  height: number;
}> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || 800;
        const h = img.naturalHeight || 800;
        const scale = Math.min(1, maxEdge / Math.max(w, h));
        const tw = Math.max(1, Math.round(w * scale));
        const th = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ aiThumbDataUrl: '', width: w, height: h });
          return;
        }
        ctx.drawImage(img, 0, 0, tw, th);
        const aiThumbDataUrl = canvas.toDataURL('image/jpeg', 0.78);
        resolve({ aiThumbDataUrl, width: w, height: h });
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gagal membaca gambar.'));
    };
    img.src = url;
  });
}

async function createVideoThumbnail(blob: Blob, maxEdge = 600): Promise<{
  aiThumbDataUrl: string;
  width: number;
  height: number;
  durationSec: number;
}> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const finish = (thumb: string, w = 1080, h = 1350, dur = 0) => {
      URL.revokeObjectURL(url);
      resolve({ aiThumbDataUrl: thumb, width: w, height: h, durationSec: dur });
    };

    const timer = window.setTimeout(() => finish('', 1080, 1350, 0), 4000);

    video.onloadedmetadata = () => {
      const targetTime = Math.min(0.5, Math.max(0, (video.duration || 1) * 0.1));
      try {
        video.currentTime = targetTime;
      } catch {
        window.clearTimeout(timer);
        finish('', video.videoWidth || 1080, video.videoHeight || 1350, video.duration || 0);
      }
    };

    video.onseeked = () => {
      window.clearTimeout(timer);
      const w = video.videoWidth || 720;
      const h = video.videoHeight || 1280;
      const scale = Math.min(1, maxEdge / Math.max(w, h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        finish(canvas.toDataURL('image/jpeg', 0.78), w, h, Math.round(video.duration || 0));
      } else {
        finish('', w, h, Math.round(video.duration || 0));
      }
    };

    video.onerror = () => {
      window.clearTimeout(timer);
      finish('', 1080, 1350, 0);
    };

    video.src = url;
  });
}

export async function processVaultMediaFile(
  file: File,
  folderName: string,
  sourceRelativePath?: string
): Promise<AssetVaultItem> {
  const { ownerId, workspaceId } = getActiveScopeIds();
  const isVideo = isVideoVaultFile(file);
  const kind: AssetMediaKind = isVideo ? 'video' : 'image';

  let storedBlob: Blob = file;
  let mimeType = file.type || (isVideo ? 'video/mp4' : 'image/jpeg');
  let aiThumbDataUrl = '';
  let width = 0;
  let height = 0;
  let durationSec: number | undefined;

  if (!isVideo && isHeicVaultFile(file)) {
    try {
      storedBlob = await convertHeicToJpeg(file);
      mimeType = 'image/jpeg';
    } catch {
      // Fallback: keep raw blob if browser/environment cannot decode HEIC
    }
  }

  if (isVideo) {
    const meta = await createVideoThumbnail(storedBlob);
    aiThumbDataUrl = meta.aiThumbDataUrl;
    width = meta.width;
    height = meta.height;
    durationSec = meta.durationSec;
  } else {
    try {
      const meta = await createImageThumbnail(storedBlob);
      aiThumbDataUrl = meta.aiThumbDataUrl;
      width = meta.width;
      height = meta.height;
    } catch {
      aiThumbDataUrl = '';
    }
  }

  const now = new Date().toISOString();
  return {
    id: createId('vault'),
    ownerId,
    workspaceId,
    folderName: folderName.trim() || 'Umum',
    name: file.name,
    mimeType,
    kind,
    blob: storedBlob,
    aiThumbDataUrl,
    width,
    height,
    durationSec,
    fileSize: storedBlob.size || file.size,
    selected: true,
    sourceRelativePath,
    createdAt: now,
    updatedAt: now,
  };
}

export async function ensureDefaultVaultFolders(): Promise<AssetVaultFolder[]> {
  const { ownerId, workspaceId } = getActiveScopeIds();
  const existing = await db.assetVaultFolders
    .where('workspaceId')
    .equals(workspaceId)
    .toArray();
  const existingNames = new Set(existing.map((f) => f.name.toLowerCase()));
  const toAdd: AssetVaultFolder[] = [];
  const now = new Date().toISOString();

  for (const name of DEFAULT_VAULT_FOLDERS) {
    if (!existingNames.has(name.toLowerCase())) {
      toAdd.push({
        id: createId('vdir'),
        ownerId,
        workspaceId,
        name,
        isDefault: true,
        createdAt: now,
      });
    }
  }

  if (toAdd.length > 0) {
    await db.assetVaultFolders.bulkPut(toAdd);
  }
  return [...existing, ...toAdd];
}

export async function createVaultFolder(name: string): Promise<AssetVaultFolder | null> {
  const clean = name.trim();
  if (!clean) return null;
  const { ownerId, workspaceId } = getActiveScopeIds();
  const existing = await db.assetVaultFolders
    .where('workspaceId')
    .equals(workspaceId)
    .toArray();
  const match = existing.find((f) => f.name.toLowerCase() === clean.toLowerCase());
  if (match) return match;

  const folder: AssetVaultFolder = {
    id: createId('vdir'),
    ownerId,
    workspaceId,
    name: clean,
    isDefault: false,
    createdAt: new Date().toISOString(),
  };
  await db.assetVaultFolders.put(folder);
  return folder;
}

export async function listVaultItems(): Promise<AssetVaultItem[]> {
  const { ownerId, workspaceId } = getActiveScopeIds();
  const items = await db.assetVaultItems
    .where('workspaceId')
    .equals(workspaceId)
    .toArray();
  return items
    .filter((it) => it.ownerId === ownerId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function addFilesToVault(
  files: File[],
  folderName: string
): Promise<AssetVaultItem[]> {
  const valid = files.filter(isSupportedVaultFile);
  const existing = await listVaultItems();
  const seen = new Set(existing.map((i) => `${i.sourceRelativePath || i.name}::${i.fileSize}`));
  const added: AssetVaultItem[] = [];

  for (const file of valid) {
    const key = `${file.name}::${file.size}`;
    if (seen.has(key)) continue;
    const item = await processVaultMediaFile(file, folderName, file.name);
    await db.assetVaultItems.put(item);
    seen.add(key);
    added.push(item);
  }
  return added;
}

export async function toggleVaultItemSelected(id: string, selected: boolean): Promise<void> {
  await db.assetVaultItems.update(id, { selected, updatedAt: new Date().toISOString() });
}

export async function moveVaultItemFolder(id: string, folderName: string): Promise<void> {
  await db.assetVaultItems.update(id, {
    folderName: folderName.trim() || 'Umum',
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteVaultItem(id: string): Promise<void> {
  await db.assetVaultItems.delete(id);
}

export async function getConnectedDirHandle(): Promise<AssetVaultDirHandleRecord | null> {
  const { ownerId, workspaceId } = getActiveScopeIds();
  const handles = await db.assetVaultHandles
    .where('workspaceId')
    .equals(workspaceId)
    .toArray();
  return handles.find((h) => h.ownerId === ownerId) || null;
}

async function traverseDirectoryHandle(
  handle: FileSystemDirectoryHandle,
  prefixPath: string,
  currentFolderName: string,
  out: Array<{ file: File; folderName: string; relativePath: string }>
): Promise<void> {
  // @ts-expect-error File System Access API async iterator
  for await (const [, entry] of handle.entries() as AsyncIterable<[string, FileSystemHandle]>) {
    if (entry.kind === 'directory') {
      const dirHandle = entry as FileSystemDirectoryHandle;
      await traverseDirectoryHandle(
        dirHandle,
        prefixPath ? `${prefixPath}/${entry.name}` : entry.name,
        entry.name,
        out
      );
    } else if (entry.kind === 'file') {
      const fileHandle = entry as FileSystemFileHandle;
      const file = await fileHandle.getFile();
      if (isSupportedVaultFile(file)) {
        out.push({
          file,
          folderName: currentFolderName || 'Umum',
          relativePath: prefixPath ? `${prefixPath}/${file.name}` : file.name,
        });
      }
    }
  }
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

export async function connectLocalFolderAndSync(): Promise<{
  connected: boolean;
  folderLabel: string;
  addedCount: number;
}> {
  const picker = (window as unknown as { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
  if (!picker) {
    throw new Error('Browser tidak mendukung showDirectoryPicker — gunakan fallback pilih folder.');
  }

  const handle = await picker();
  const { ownerId, workspaceId } = getActiveScopeIds();
  const now = new Date().toISOString();

  await db.assetVaultHandles.put({
    id: `handle_${workspaceId}`,
    ownerId,
    workspaceId,
    folderLabel: handle.name,
    handle,
    lastSyncedAt: now,
  });

  const addedCount = await syncFromDirectoryHandle(handle);
  return { connected: true, folderLabel: handle.name, addedCount };
}

export async function syncConnectedFolder(): Promise<{ addedCount: number; folderLabel: string }> {
  const rec = await getConnectedDirHandle();
  if (!rec) {
    throw new Error('Belum ada folder lokal yang terhubung.');
  }
  // @ts-expect-error FileSystemDirectoryHandle permission method
  const perm = await rec.handle.requestPermission?.({ mode: 'read' });
  if (perm && perm !== 'granted') {
    throw new Error('Izin membaca folder lokal ditolak.');
  }
  const addedCount = await syncFromDirectoryHandle(rec.handle);
  await db.assetVaultHandles.update(rec.id, { lastSyncedAt: new Date().toISOString() });
  return { addedCount, folderLabel: rec.folderLabel };
}

async function syncFromDirectoryHandle(handle: FileSystemDirectoryHandle): Promise<number> {
  const discovered: Array<{ file: File; folderName: string; relativePath: string }> = [];
  await traverseDirectoryHandle(handle, '', 'Umum', discovered);

  const existing = await listVaultItems();
  const seen = new Set(existing.map((it) => `${it.sourceRelativePath || it.name}::${it.fileSize}`));
  let added = 0;

  for (const entry of discovered) {
    const dedupeKey = `${entry.relativePath}::${entry.file.size}`;
    if (seen.has(dedupeKey)) continue;
    await createVaultFolder(entry.folderName);
    const item = await processVaultMediaFile(entry.file, entry.folderName, entry.relativePath);
    await db.assetVaultItems.put(item);
    seen.add(dedupeKey);
    added += 1;
  }
  return added;
}

export async function importFromWebkitDirectoryInput(fileList: FileList): Promise<number> {
  const files = Array.from(fileList).filter(isSupportedVaultFile);
  const existing = await listVaultItems();
  const seen = new Set(existing.map((it) => `${it.sourceRelativePath || it.name}::${it.fileSize}`));
  let added = 0;

  for (const file of files) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const segments = rel.split('/').filter(Boolean);
    const folderName = segments.length >= 3 ? segments[segments.length - 2] : 'Umum';
    const dedupeKey = `${rel}::${file.size}`;
    if (seen.has(dedupeKey)) continue;

    await createVaultFolder(folderName);
    const item = await processVaultMediaFile(file, folderName, rel);
    await db.assetVaultItems.put(item);
    seen.add(dedupeKey);
    added += 1;
  }
  return added;
}

/**
 * Smart non-repeating photo picker for Carousel Studio & AI Auto Pilot.
 * Matches folder name & filename keywords against topic tokens, avoiding duplicate picks.
 */
const USED_ASSETS_KEY_PREFIX = 'cozel_used_vault_assets_v1:';

function getUsedAssetsStorageKey(): string {
  const { ownerId, workspaceId } = getActiveScopeIds();
  return `${USED_ASSETS_KEY_PREFIX}${ownerId}:${workspaceId}`;
}

export function getUsedVaultAssetIds(): string[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(getUsedAssetsStorageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export function markVaultAssetsUsed(assetIds: string[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const clean = assetIds.filter((id) => typeof id === 'string' && id.trim().length > 0);
  if (clean.length === 0) return;
  try {
    const incoming = new Set(clean);
    const prev = getUsedVaultAssetIds().filter((id) => !incoming.has(id));
    const next = [...prev, ...Array.from(incoming)].slice(-500);
    window.localStorage.setItem(getUsedAssetsStorageKey(), JSON.stringify(next));
  } catch {
    // ignore storage quota issues
  }
}

export function clearUsedVaultAssetIds(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(getUsedAssetsStorageKey());
  } catch {
    // ignore
  }
}

/**
 * Picks photos from the candidate pool prioritizing assets that have NOT been used
 * in previous contents/decks. Only recycles oldest-used photos once the entire pool
 * has been exhausted.
 */
export function selectFreshPhotosForContent(
  pool: AssetVaultItem[],
  topic: string,
  count: number,
  extraExcludeIds?: Set<string>
): AssetVaultItem[] {
  const images = pool.filter((item) => item.kind === 'image');
  if (images.length === 0 || count <= 0) return [];

  const usedOrdered = getUsedVaultAssetIds();
  const usedRank = new Map<string, number>();
  usedOrdered.forEach((id, idx) => usedRank.set(id, idx));

  const usedSet = new Set<string>(usedOrdered);
  if (extraExcludeIds) {
    extraExcludeIds.forEach((id) => usedSet.add(id));
  }

  const tokens = topic
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  const scoreItem = (item: AssetVaultItem, idx: number): number => {
    const hay = `${item.folderName} ${item.name} ${item.sourceRelativePath || ''}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (item.folderName.toLowerCase().includes(tok)) score += 4;
      if (hay.includes(tok)) score += 2;
    }
    if (item.folderName.toLowerCase() === 'cover') score += 1;
    score += ((idx * 7) % 10) * 0.05;
    return score;
  };

  const unused = images
    .filter((item) => !usedSet.has(item.id))
    .map((item, idx) => ({ item, score: scoreItem(item, idx) }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);

  const picked: AssetVaultItem[] = unused.slice(0, count);
  if (picked.length >= count) return picked;

  const pickedIds = new Set(picked.map((p) => p.id));
  const recyclePool = images
    .filter((item) => !pickedIds.has(item.id))
    .map((item, idx) => {
      const hasHistory = usedRank.has(item.id);
      const rank = hasHistory ? (usedRank.get(item.id) as number) : -1;
      const inExtra = extraExcludeIds?.has(item.id) ? 1 : 0;
      return { item, inExtra, rank, score: scoreItem(item, idx) };
    })
    .sort((a, b) => {
      if (a.inExtra !== b.inExtra) return a.inExtra - b.inExtra;
      if (a.rank !== b.rank) return a.rank - b.rank;
      return b.score - a.score;
    });

  for (const entry of recyclePool) {
    if (picked.length >= count) break;
    picked.push(entry.item);
  }
  return picked;
}

export function selectBestPhotosForTopic(
  items: AssetVaultItem[],
  topic: string,
  count: number,
  excludeIds: Set<string> = new Set()
): AssetVaultItem[] {
  const eligible = items.filter(
    (item) => item.kind === 'image' && item.selected && !excludeIds.has(item.id)
  );
  if (eligible.length === 0 || count <= 0) return [];

  const tokens = topic
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  const scored = eligible.map((item, idx) => {
    const hay = `${item.folderName} ${item.name} ${item.sourceRelativePath || ''}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (item.folderName.toLowerCase().includes(tok)) score += 4;
      if (hay.includes(tok)) score += 2;
    }
    if (item.folderName.toLowerCase() === 'cover') score += 1;
    // Slight deterministic diversity factor
    score += ((idx * 7) % 10) * 0.05;
    return { item, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, count).map((s) => s.item);
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file lokal.'));
    reader.readAsDataURL(blob);
  });
}
