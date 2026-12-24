import Dexie, { type Table } from 'dexie';
import type { AspectRatioKey, Project, ProjectVersion, SyncStatus } from '@/types/project';
import type {
  Brand,
  CarouselTemplate,
  ContentLibraryItem,
  ExportHistoryItem,
  FontRecord,
  ReferenceImageRecord,
  StoredAsset,
} from '@/types/domain';

export interface SyncMetadataRecord {
  id: string;
  entityType: 'project' | 'brand' | 'template' | 'content_library' | 'font' | 'asset';
  entityId: string;
  localUpdatedAt: string;
  cloudUpdatedAt: string | null;
  syncStatus: SyncStatus;
  lastError?: string;
}

export interface PreferenceRecord {
  key: string;
  value: unknown;
}

import type { CanonicalCarouselPayload } from '@/types/ai';
import type { SavedAnalyticsAuditRecord } from '@/types/analytics';
import type { ContentIdeationTree } from '@/types/ideation';
import type { ContentPhasingTimelinePlan } from '@/types/phasing';
import type { ClientReviewCommentRecord, ClientReviewLinkRecord } from '@/types/pipeline';
import type { VideoScriptRecord } from '@/types/videoScript';
import type { LocalDraftState } from '@/services/ai/agentSkills';
import type {
  AssetVaultDirHandleRecord,
  AssetVaultFolder,
  AssetVaultItem,
} from '@/types/assetVault';
import type { AutoPilotRunRecord } from '@/types/autopilot';
import type { StudioDeck } from '@/types/carouselStudio';

import type { CreateScript } from '@/services/studio/createScripts';

export interface StoredChatMessage {
  scriptId?: string;
  id: string;
  role: 'user' | 'assistant';
  kind?: 'chat' | 'prompt';
  text?: string;
  payload?: CanonicalCarouselPayload | null;
  isError?: boolean;
  format?: 'csv' | 'batch-csv' | 'txt' | 'json';
  phase?: 'thinking' | 'streaming' | 'done';
  visibleChars?: number;
}

export interface ChatSessionRecord {
  id: string;
  ownerId?: string;
  brandId?: string | null;
  title: string;
  messages: StoredChatMessage[];
  localDraft: LocalDraftState;
  previewData: CanonicalCarouselPayload | null;
  ideationTree?: ContentIdeationTree | null;
  selectedTemplateId: string;
  aspectRatio: AspectRatioKey;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  syncStatus: SyncStatus;
}

export interface SyncConflictRecord {
  id: string;
  entityType: 'project';
  entityId: string;
  title: string;
  localProject: Project;
  cloudProject: Project;
  detectedAt: string;
}

export interface SavedIdeationRecord {
  id: string;
  ownerId: string;
  brandId?: string | null;
  title: string;
  mainNiche: string;
  brandObjective: string;
  status: 'active' | 'archived';
  totalIdeas: number;
  scriptedIdeas: number;
  tree: ContentIdeationTree;
  phasingPlan?: ContentPhasingTimelinePlan | null;
  chatSessionId?: string;
  chatMessages: StoredChatMessage[];
  createdAt: string;
  updatedAt: string;
  syncStatus: SyncStatus;
}

export class CarouselStudioDB extends Dexie {
  projects!: Table<Project, string>;
  projectVersions!: Table<ProjectVersion, string>;
  brands!: Table<Brand, string>;
  templates!: Table<CarouselTemplate, string>;
  fonts!: Table<FontRecord, string>;
  assets!: Table<StoredAsset, string>;
  referenceImages!: Table<ReferenceImageRecord, string>;
  contentLibrary!: Table<ContentLibraryItem, string>;
  exportHistory!: Table<ExportHistoryItem, string>;
  syncMetadata!: Table<SyncMetadataRecord, string>;
  syncConflicts!: Table<SyncConflictRecord, string>;
  preferences!: Table<PreferenceRecord, string>;
  chatSessions!: Table<ChatSessionRecord, string>;
  ideationBoards!: Table<SavedIdeationRecord, string>;
  analyticsAudits!: Table<SavedAnalyticsAuditRecord, string>;
  clientReviewLinks!: Table<ClientReviewLinkRecord, string>;
  clientReviewComments!: Table<ClientReviewCommentRecord, string>;
  videoScripts!: Table<VideoScriptRecord, string>;
  assetVaultItems!: Table<AssetVaultItem, string>;
  assetVaultFolders!: Table<AssetVaultFolder, string>;
  assetVaultHandles!: Table<AssetVaultDirHandleRecord, string>;
  createScripts!: Table<CreateScript, string>;
  studioDecks!: Table<StudioDeck, string>;
  autopilotRuns!: Table<AutoPilotRunRecord, string>;

  constructor() {
    super('carousel_studio_v2');
    this.version(1).stores({
      projects: 'id, title, brandId, status, updatedAt, createdAt, syncStatus',
      projectVersions: 'id, projectId, versionNumber, createdAt',
      brands: 'id, name, updatedAt',
      templates: 'id, category, name, isBuiltIn',
      fonts: 'id, family, format, createdAt',
      assets: 'id, projectId, type, createdAt',
      referenceImages: 'id, projectId, createdAt',
      contentLibrary: 'id, category, title, updatedAt',
      exportHistory: 'id, projectId, format, createdAt',
      syncMetadata: 'id, entityType, entityId, syncStatus',
      syncConflicts: 'id, entityId, detectedAt',
      preferences: 'key',
    });
    this.version(2).stores({
      projects: 'id, title, brandId, status, updatedAt, createdAt, syncStatus',
      projectVersions: 'id, projectId, versionNumber, createdAt',
      brands: 'id, name, updatedAt',
      templates: 'id, category, name, isBuiltIn',
      fonts: 'id, family, format, createdAt',
      assets: 'id, projectId, type, createdAt',
      referenceImages: 'id, projectId, createdAt',
      contentLibrary: 'id, category, title, updatedAt',
      exportHistory: 'id, projectId, format, createdAt',
      syncMetadata: 'id, entityType, entityId, syncStatus',
      syncConflicts: 'id, entityId, detectedAt',
      preferences: 'key',
      chatSessions: 'id, updatedAt, expiresAt, syncStatus',
    });
    this.version(3).stores({
      projects: 'id, ownerId, title, brandId, status, updatedAt, createdAt, syncStatus',
      projectVersions: 'id, projectId, versionNumber, createdAt',
      brands: 'id, name, updatedAt',
      templates: 'id, category, name, isBuiltIn',
      fonts: 'id, family, format, createdAt',
      assets: 'id, projectId, type, createdAt',
      referenceImages: 'id, projectId, createdAt',
      contentLibrary: 'id, category, title, updatedAt',
      exportHistory: 'id, projectId, format, createdAt',
      syncMetadata: 'id, entityType, entityId, syncStatus',
      syncConflicts: 'id, entityId, detectedAt',
      preferences: 'key',
      chatSessions: 'id, ownerId, updatedAt, expiresAt, syncStatus',
    });
    this.version(4).stores({
      projects: 'id, ownerId, title, brandId, status, updatedAt, createdAt, syncStatus',
      projectVersions: 'id, projectId, versionNumber, createdAt',
      brands: 'id, name, updatedAt',
      templates: 'id, category, name, isBuiltIn',
      fonts: 'id, family, format, createdAt',
      assets: 'id, projectId, type, createdAt',
      referenceImages: 'id, projectId, createdAt',
      contentLibrary: 'id, category, title, updatedAt',
      exportHistory: 'id, projectId, format, createdAt',
      syncMetadata: 'id, entityType, entityId, syncStatus',
      syncConflicts: 'id, entityId, detectedAt',
      preferences: 'key',
      chatSessions: 'id, ownerId, updatedAt, expiresAt, syncStatus',
      ideationBoards: 'id, ownerId, title, status, updatedAt, createdAt, syncStatus',
    });
    this.version(5).stores({
      projects: 'id, ownerId, title, brandId, status, updatedAt, createdAt, syncStatus',
      projectVersions: 'id, projectId, versionNumber, createdAt',
      brands: 'id, name, updatedAt',
      templates: 'id, category, name, isBuiltIn',
      fonts: 'id, family, format, createdAt',
      assets: 'id, projectId, type, createdAt',
      referenceImages: 'id, projectId, createdAt',
      contentLibrary: 'id, category, title, updatedAt',
      exportHistory: 'id, projectId, format, createdAt',
      syncMetadata: 'id, entityType, entityId, syncStatus',
      syncConflicts: 'id, entityId, detectedAt',
      preferences: 'key',
      chatSessions: 'id, ownerId, updatedAt, expiresAt, syncStatus',
      ideationBoards: 'id, ownerId, title, status, updatedAt, createdAt, syncStatus',
      analyticsAudits: 'id, ownerId, kind, platform, updatedAt, createdAt, syncStatus',
    });
    this.version(6).stores({
      projects: 'id, ownerId, title, brandId, status, pipelineStage, updatedAt, createdAt, syncStatus',
      projectVersions: 'id, projectId, versionNumber, createdAt',
      brands: 'id, name, updatedAt',
      templates: 'id, category, name, isBuiltIn',
      fonts: 'id, family, format, createdAt',
      assets: 'id, projectId, type, createdAt',
      referenceImages: 'id, projectId, createdAt',
      contentLibrary: 'id, category, title, updatedAt',
      exportHistory: 'id, projectId, format, createdAt',
      syncMetadata: 'id, entityType, entityId, syncStatus',
      syncConflicts: 'id, entityId, detectedAt',
      preferences: 'key',
      chatSessions: 'id, ownerId, updatedAt, expiresAt, syncStatus',
      ideationBoards: 'id, ownerId, title, status, updatedAt, createdAt, syncStatus',
      analyticsAudits: 'id, ownerId, kind, platform, updatedAt, createdAt, syncStatus',
      clientReviewLinks: 'id, ownerId, projectId, shareToken, reviewStatus, updatedAt',
      clientReviewComments: 'id, reviewLinkId, slideIndex, isResolved, createdAt',
      videoScripts: 'id, ownerId, brandId, platform, pipelineStage, updatedAt, createdAt, syncStatus',
    });
    this.version(7).stores({
      projects: 'id, ownerId, title, brandId, status, pipelineStage, updatedAt, createdAt, syncStatus',
      projectVersions: 'id, projectId, versionNumber, createdAt',
      brands: 'id, name, updatedAt',
      templates: 'id, category, name, isBuiltIn',
      fonts: 'id, family, format, createdAt',
      assets: 'id, projectId, type, createdAt',
      referenceImages: 'id, projectId, createdAt',
      contentLibrary: 'id, category, title, updatedAt',
      exportHistory: 'id, projectId, format, createdAt',
      syncMetadata: 'id, entityType, entityId, syncStatus',
      syncConflicts: 'id, entityId, detectedAt',
      preferences: 'key',
      chatSessions: 'id, ownerId, brandId, updatedAt, expiresAt, syncStatus',
      ideationBoards: 'id, ownerId, brandId, title, status, updatedAt, createdAt, syncStatus',
      analyticsAudits: 'id, ownerId, brandId, kind, platform, updatedAt, createdAt, syncStatus',
      clientReviewLinks: 'id, ownerId, brandId, projectId, shareToken, reviewStatus, updatedAt',
      clientReviewComments: 'id, reviewLinkId, slideIndex, isResolved, createdAt',
      videoScripts: 'id, ownerId, brandId, platform, pipelineStage, updatedAt, createdAt, syncStatus',
    });
    this.version(8).stores({
      projects: 'id, ownerId, title, brandId, status, pipelineStage, updatedAt, createdAt, syncStatus',
      projectVersions: 'id, projectId, versionNumber, createdAt',
      brands: 'id, name, updatedAt',
      templates: 'id, category, name, isBuiltIn',
      fonts: 'id, family, format, createdAt',
      assets: 'id, projectId, type, createdAt',
      referenceImages: 'id, projectId, createdAt',
      contentLibrary: 'id, category, title, updatedAt',
      exportHistory: 'id, projectId, format, createdAt',
      syncMetadata: 'id, entityType, entityId, syncStatus',
      syncConflicts: 'id, entityId, detectedAt',
      preferences: 'key',
      chatSessions: 'id, ownerId, brandId, updatedAt, expiresAt, syncStatus',
      ideationBoards: 'id, ownerId, brandId, title, status, updatedAt, createdAt, syncStatus',
      analyticsAudits: 'id, ownerId, brandId, kind, platform, updatedAt, createdAt, syncStatus',
      clientReviewLinks: 'id, ownerId, brandId, projectId, shareToken, reviewStatus, updatedAt',
      clientReviewComments: 'id, reviewLinkId, slideIndex, isResolved, createdAt',
      videoScripts: 'id, ownerId, brandId, platform, pipelineStage, updatedAt, createdAt, syncStatus',
      assetVaultItems: 'id, ownerId, workspaceId, folderName, kind, selected, sourceRelativePath, createdAt',
      assetVaultFolders: 'id, ownerId, workspaceId, name, createdAt',
      assetVaultHandles: 'id, ownerId, workspaceId, lastSyncedAt',
      studioDecks: 'id, ownerId, workspaceId, updatedAt, createdAt',
      autopilotRuns: 'id, ownerId, workspaceId, status, updatedAt, createdAt',
    });
    this.version(9).stores({createScripts: 'id, scope, updatedAt'});
  }
}

export const db = new CarouselStudioDB();

export async function clearAllLocalData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.projects,
      db.projectVersions,
      db.brands,
      db.fonts,
      db.assets,
      db.referenceImages,
      db.contentLibrary,
      db.exportHistory,
      db.syncMetadata,
      db.syncConflicts,
      db.preferences,
      db.chatSessions,
      db.ideationBoards,
      db.analyticsAudits,
      db.clientReviewLinks,
      db.clientReviewComments,
      db.videoScripts,
      db.assetVaultItems,
      db.assetVaultFolders,
      db.assetVaultHandles,
      db.createScripts,
      db.studioDecks,
      db.autopilotRuns,
    ],
    async () => {
      await Promise.all([
        db.projects.clear(),
        db.projectVersions.clear(),
        db.brands.clear(),
        db.fonts.clear(),
        db.assets.clear(),
        db.referenceImages.clear(),
        db.contentLibrary.clear(),
        db.exportHistory.clear(),
        db.syncMetadata.clear(),
        db.syncConflicts.clear(),
        db.preferences.clear(),
        db.chatSessions.clear(),
        db.ideationBoards.clear(),
        db.analyticsAudits.clear(),
        db.clientReviewLinks.clear(),
        db.clientReviewComments.clear(),
        db.videoScripts.clear(),
        db.assetVaultItems.clear(),
        db.assetVaultFolders.clear(),
        db.assetVaultHandles.clear(),
        db.createScripts.clear(),
        db.studioDecks.clear(),
        db.autopilotRuns.clear(),
      ]);
    }
  );
}
