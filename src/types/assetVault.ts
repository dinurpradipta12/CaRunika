export const DEFAULT_VAULT_FOLDERS = [
  'Umum',
  'Cover',
  'Produk',
  'BTS',
  'Testimoni',
  'Screenshot',
] as const;

export type AssetMediaKind = 'image' | 'video';

export interface AssetVaultFolder {
  id: string;
  ownerId: string;
  workspaceId: string;
  name: string;
  isDefault?: boolean;
  createdAt: string;
}

export interface AssetVaultItem {
  id: string;
  ownerId: string;
  workspaceId: string;
  folderName: string;
  name: string;
  mimeType: string;
  kind: AssetMediaKind;
  blob: Blob;
  /** Compressed JPEG thumbnail (~600px) for AI Vision & fast grid previews */
  aiThumbDataUrl: string;
  width?: number;
  height?: number;
  durationSec?: number;
  fileSize: number;
  selected: boolean;
  sourceRelativePath?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AssetVaultDirHandleRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  folderLabel: string;
  handle: FileSystemDirectoryHandle;
  lastSyncedAt: string;
}
