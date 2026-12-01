import { listSavedAnalyticsAudits } from '@/services/analytics/analyticsStorageService';
import { loadActiveChatSessions, syncPendingChatSessionsToCloud } from '@/services/chat/chatSessionService';
import { loadSavedIdeations } from '@/services/ideation/ideationLibraryService';
import { listOwnerReviewLinks } from '@/services/pipeline/clientReviewService';
import { db, type SyncConflictRecord } from '@/services/storage/db';
import { localPrefs } from '@/services/storage/localPrefs';
import {
  getCurrentPermanentUser,
  getSupabaseClient,
  isSupabaseConfigured,
} from '@/services/supabase/client';
import { listVideoScripts } from '@/services/video/videoScriptStorage';
import type { Brand, ContentLibraryItem } from '@/types/domain';
import type { Project } from '@/types/project';
import { createId } from '@/utils/id';

export interface SyncRunSummary {
  syncedCount: number;
  conflictCount: number;
  failedCount: number;
  offline: boolean;
  message: string;
}

async function persistSyncedProject(project: Project, cloudUpdatedAt: string): Promise<Project> {
  const syncedProject: Project = {
    ...project,
    cloudUpdatedAt,
    syncStatus: 'synced',
  };
  await db.projects.put(syncedProject);
  await db.syncMetadata.put({
    id: `project_${project.id}`,
    entityType: 'project',
    entityId: project.id,
    localUpdatedAt: project.updatedAt,
    cloudUpdatedAt,
    syncStatus: 'synced',
  });
  return syncedProject;
}

async function persistSyncConflict(
  project: Project,
  cloudProject: Project
): Promise<{
  status: 'conflict';
  conflict: SyncConflictRecord;
  updatedProject: Project;
}> {
  const conflictRecord: SyncConflictRecord = {
    id: `conflict_${project.id}`,
    entityType: 'project',
    entityId: project.id,
    title: project.title,
    localProject: project,
    cloudProject,
    detectedAt: new Date().toISOString(),
  };
  await db.syncConflicts.put(conflictRecord);
  const marked: Project = { ...project, syncStatus: 'conflict' };
  await db.projects.put(marked);
  return { status: 'conflict', conflict: conflictRecord, updatedProject: marked };
}

function isEdgeFunctionUnavailableError(message: string): boolean {
  return /failed to send a request|edge function|404|not found|relay|fetch/i.test(message);
}

export async function syncProjectToCloud(project: Project): Promise<{
  status: 'synced' | 'conflict' | 'failed' | 'offline';
  conflict?: SyncConflictRecord;
  updatedProject?: Project;
  error?: string;
}> {
  if (!isSupabaseConfigured()) {
    return { status: 'offline' };
  }

  const client = getSupabaseClient();
  if (!client) return { status: 'offline' };

  const user = await getCurrentPermanentUser();
  if (!user) {
    return { status: 'failed', error: 'Masuk dengan Google terlebih dahulu untuk sinkronisasi cloud.' };
  }

  try {
    const useEdgeSync = import.meta.env.VITE_USE_EDGE_SYNC_PROJECT === 'true';
    if (useEdgeSync) {
      const { data, error } = await client.functions.invoke('sync-project', {
        body: {
          projectId: project.id,
          expectedCloudUpdatedAt: project.cloudUpdatedAt ?? null,
          localUpdatedAt: project.updatedAt,
          projectData: project,
        },
      });

      if (!error) {
        if (data?.conflict && data?.cloudProject) {
          return await persistSyncConflict(project, data.cloudProject as Project);
        }
        const cloudUpdatedAt = (data?.cloudUpdatedAt as string) || new Date().toISOString();
        const syncedProject = await persistSyncedProject(project, cloudUpdatedAt);
        return { status: 'synced', updatedProject: syncedProject };
      }

      if (!isEdgeFunctionUnavailableError(error.message)) {
        return { status: 'failed', error: error.message };
      }
    }

    // Direct owner-scoped RLS table upsert (avoids CORS preflight failures when Edge Functions are not deployed).
    const nowIso = new Date().toISOString();
    const { data: upserted, error: upsertError } = await client
      .from('projects')
      .upsert(
        {
          id: project.id,
          owner_id: user.id,
          workspace_key: project.ownerId || localPrefs.ensureWorkspaceUserId(),
          brand_id: project.brandId ?? null,
          title: project.title,
          platform: project.platform || 'Instagram',
          width: project.width,
          height: project.height,
          project_data: project,
          updated_at: nowIso,
        },
        { onConflict: 'id' }
      )
      .select('updated_at')
      .single();

    if (upsertError) {
      return { status: 'failed', error: upsertError.message };
    }

    const fallbackUpdatedAt = (upserted?.updated_at as string | undefined) || nowIso;
    const syncedProject = await persistSyncedProject(project, fallbackUpdatedAt);
    return { status: 'synced', updatedProject: syncedProject };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Sync failed';
    await db.syncMetadata.put({
      id: `project_${project.id}`,
      entityType: 'project',
      entityId: project.id,
      localUpdatedAt: project.updatedAt,
      cloudUpdatedAt: project.cloudUpdatedAt ?? null,
      syncStatus: 'failed',
      lastError: msg,
    });
    return { status: 'failed', error: msg };
  }
}

export async function syncAllPendingProjects(): Promise<SyncRunSummary> {
  if (!isSupabaseConfigured()) {
    return {
      syncedCount: 0,
      conflictCount: 0,
      failedCount: 0,
      offline: true,
      message: 'Local-first mode active (Supabase env variables not set).',
    };
  }

  const activeOwnerId = localPrefs.ensureWorkspaceUserId();
  const projects = await db.projects.toArray();
  let syncedCount = 0;
  let conflictCount = 0;
  let failedCount = 0;

  for (const proj of projects) {
    if (proj.ownerId && proj.ownerId !== activeOwnerId) continue;
    if (proj.syncStatus === 'synced') continue;
    const res = await syncProjectToCloud(proj);
    if (res.status === 'synced') syncedCount++;
    else if (res.status === 'conflict') conflictCount++;
    else if (res.status === 'failed') failedCount++;
  }

  await syncPendingChatSessionsToCloud();

  return {
    syncedCount,
    conflictCount,
    failedCount,
    offline: false,
    message:
      conflictCount > 0
        ? `Synced ${syncedCount} project(s). ${conflictCount} conflict(s) require your choice.`
        : `Synced ${syncedCount} project(s).`,
  };
}

export async function resolveProjectConflict(
  conflictId: string,
  resolution: 'keep-local' | 'keep-cloud' | 'keep-both'
): Promise<void> {
  const conflict = await db.syncConflicts.get(conflictId);
  if (!conflict) return;

  if (resolution === 'keep-local') {
    const next: Project = {
      ...conflict.localProject,
      cloudUpdatedAt: conflict.cloudProject.cloudUpdatedAt || conflict.cloudProject.updatedAt,
      updatedAt: new Date().toISOString(),
      syncStatus: 'pending',
    };
    await db.projects.put(next);
    await syncProjectToCloud(next);
  } else if (resolution === 'keep-cloud') {
    const next: Project = {
      ...conflict.cloudProject,
      syncStatus: 'synced',
    };
    await db.projects.put(next);
  } else {
    // Keep both without losing any work!
    const cloudChosen: Project = {
      ...conflict.cloudProject,
      syncStatus: 'synced',
    };
    const localDuplicate: Project = {
      ...structuredClone(conflict.localProject),
      id: createId('proj'),
      title: `${conflict.localProject.title} (Local Conflict Copy)`,
      cloudUpdatedAt: undefined,
      updatedAt: new Date().toISOString(),
      syncStatus: 'local-only',
    };
    await db.projects.put(cloudChosen);
    await db.projects.put(localDuplicate);
  }

  await db.syncConflicts.delete(conflictId);
}

export async function exportWorkspaceBackupJson(): Promise<string> {
  const activeOwnerId = localPrefs.ensureWorkspaceUserId();
  const [projects, brands, contentLibrary, preferences] = await Promise.all([
    db.projects.toArray(),
    db.brands.toArray(),
    db.contentLibrary.toArray(),
    db.preferences.toArray(),
  ]);
  const scopedProjects = projects.filter((p) => !p.ownerId || p.ownerId === activeOwnerId);
  const scopedPrefs = preferences.filter(
    (pref) => pref.key === `app_settings:${activeOwnerId}` || pref.key === 'app_settings'
  );
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 2,
      workspaceUserId: activeOwnerId,
      projects: scopedProjects,
      brands,
      contentLibrary,
      preferences: scopedPrefs,
    },
    null,
    2
  );
}

export async function importWorkspaceBackupJson(rawJson: string): Promise<{ projectsImported: number; brandsImported: number }> {
  const parsed = JSON.parse(rawJson) as {
    projects?: Project[];
    brands?: Brand[];
    contentLibrary?: ContentLibraryItem[];
  };

  const projects = Array.isArray(parsed.projects) ? parsed.projects : [];
  const brands = Array.isArray(parsed.brands) ? parsed.brands : [];
  const library = Array.isArray(parsed.contentLibrary) ? parsed.contentLibrary : [];

  await db.transaction('rw', [db.projects, db.brands, db.contentLibrary], async () => {
    if (projects.length > 0) await db.projects.bulkPut(projects);
    if (brands.length > 0) await db.brands.bulkPut(brands);
    if (library.length > 0) await db.contentLibrary.bulkPut(library);
  });

  return {
    projectsImported: projects.length,
    brandsImported: brands.length,
  };
}

interface CloudProjectRow {
  id: string;
  owner_id: string;
  workspace_key?: string | null;
  brand_id?: string | null;
  title?: string | null;
  platform?: string | null;
  width?: number | null;
  height?: number | null;
  project_data?: Project | null;
  updated_at?: string | null;
}

/**
 * Pulls all projects owned by the currently logged-in Supabase user from the cloud
 * and merges newer or missing records into local IndexedDB.
 */
export async function pullProjectsFromCloud(): Promise<{
  pulledCount: number;
  error?: string;
}> {
  if (!isSupabaseConfigured()) {
    return { pulledCount: 0 };
  }

  const client = getSupabaseClient();
  const user = await getCurrentPermanentUser();
  if (!client || !user) {
    return { pulledCount: 0 };
  }

  try {
    const activeOwnerId = localPrefs.ensureWorkspaceUserId(`sb_${user.id}`);
    const { data, error } = await client
      .from('projects')
      .select('id, owner_id, workspace_key, brand_id, title, platform, width, height, project_data, updated_at')
      .eq('owner_id', user.id)
      .order('updated_at', { ascending: false });

    if (error) {
      return { pulledCount: 0, error: error.message };
    }

    if (!Array.isArray(data) || data.length === 0) {
      return { pulledCount: 0 };
    }

    let pulledCount = 0;
    for (const row of data as CloudProjectRow[]) {
      if (!row?.project_data || typeof row.project_data !== 'object') continue;
      const cloudProject = row.project_data;
      const local = await db.projects.get(row.id);
      const cloudUpdatedMs = new Date(row.updated_at || cloudProject.updatedAt || 0).getTime();
      const localUpdatedMs = local ? new Date(local.updatedAt || 0).getTime() : -1;

      const shouldMerge =
        !local ||
        local.syncStatus === 'synced' ||
        cloudUpdatedMs >= localUpdatedMs;

      if (!shouldMerge) continue;

      const merged: Project = {
        ...cloudProject,
        id: row.id,
        ownerId: activeOwnerId || row.workspace_key || cloudProject.ownerId,
        brandId: row.brand_id ?? cloudProject.brandId ?? null,
        cloudUpdatedAt: row.updated_at || cloudProject.cloudUpdatedAt || new Date().toISOString(),
        syncStatus: 'synced',
      };
      await db.projects.put(merged);
      pulledCount++;
    }

    return { pulledCount };
  } catch (err) {
    return {
      pulledCount: 0,
      error: err instanceof Error ? err.message : 'Gagal menarik project dari cloud.',
    };
  }
}

/**
 * Deletes a single project from Supabase cloud for the signed-in user.
 */
export async function deleteProjectFromCloud(projectId: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const client = getSupabaseClient();
  const user = await getCurrentPermanentUser();
  if (!client || !user) return;

  try {
    await client
      .from('projects')
      .delete()
      .eq('id', projectId)
      .eq('owner_id', user.id);
  } catch {
    // Non-fatal; local deletion already completed
  }
}

function isLegacyPreAuthOwner(ownerId?: string | null): boolean {
  if (!ownerId) return true;
  return ownerId.startsWith('usr_') || ownerId === 'guest';
}

/**
 * Claims pre-authentication local records (anonymous/usr_* workspace IDs or missing ownerId)
 * onto the newly logged-in Google account's deterministic workspace key (`sb_<uid>`).
 */
export async function migrateLegacyLocalDataToAccount(nextOwnerId: string): Promise<{
  migratedProjects: number;
  migratedRecords: number;
}> {
  if (!nextOwnerId) {
    return { migratedProjects: 0, migratedRecords: 0 };
  }

  let migratedProjects = 0;
  let migratedRecords = 0;

  await db.transaction(
    'rw',
    [
      db.projects,
      db.brands,
      db.chatSessions,
      db.ideationBoards,
      db.analyticsAudits,
      db.clientReviewLinks,
      db.videoScripts,
      db.preferences,
    ],
    async () => {
      const projects = await db.projects.toArray();
      for (const proj of projects) {
        if (isLegacyPreAuthOwner(proj.ownerId) && proj.ownerId !== nextOwnerId) {
          await db.projects.put({
            ...proj,
            ownerId: nextOwnerId,
            syncStatus: proj.syncStatus === 'local-only' ? 'pending' : proj.syncStatus,
          });
          migratedProjects++;
          migratedRecords++;
        }
      }

      const brands = await db.brands.toArray();
      for (const brand of brands) {
        if (isLegacyPreAuthOwner(brand.ownerId) && brand.ownerId !== nextOwnerId) {
          await db.brands.put({ ...brand, ownerId: nextOwnerId });
          migratedRecords++;
        }
      }

      const sessions = await db.chatSessions.toArray();
      for (const session of sessions) {
        if (isLegacyPreAuthOwner(session.ownerId) && session.ownerId !== nextOwnerId) {
          await db.chatSessions.put({
            ...session,
            ownerId: nextOwnerId,
            syncStatus: session.syncStatus === 'local-only' ? 'pending' : session.syncStatus,
          });
          migratedRecords++;
        }
      }

      const ideations = await db.ideationBoards.toArray();
      for (const board of ideations) {
        if (isLegacyPreAuthOwner(board.ownerId) && board.ownerId !== nextOwnerId) {
          await db.ideationBoards.put({
            ...board,
            ownerId: nextOwnerId,
            syncStatus: board.syncStatus === 'local-only' ? 'pending' : board.syncStatus,
          });
          migratedRecords++;
        }
      }

      const audits = await db.analyticsAudits.toArray();
      for (const audit of audits) {
        if (isLegacyPreAuthOwner(audit.ownerId) && audit.ownerId !== nextOwnerId) {
          await db.analyticsAudits.put({ ...audit, ownerId: nextOwnerId });
          migratedRecords++;
        }
      }

      const reviewLinks = await db.clientReviewLinks.toArray();
      for (const link of reviewLinks) {
        if (isLegacyPreAuthOwner(link.ownerId) && link.ownerId !== nextOwnerId) {
          await db.clientReviewLinks.put({ ...link, ownerId: nextOwnerId });
          migratedRecords++;
        }
      }

      const scripts = await db.videoScripts.toArray();
      for (const script of scripts) {
        if (isLegacyPreAuthOwner(script.ownerId) && script.ownerId !== nextOwnerId) {
          await db.videoScripts.put({
            ...script,
            ownerId: nextOwnerId,
            syncStatus: script.syncStatus === 'local-only' ? 'pending' : script.syncStatus,
          });
          migratedRecords++;
        }
      }

      const targetPrefKey = `app_settings:${nextOwnerId}`;
      const existingTargetPref = await db.preferences.get(targetPrefKey);
      if (!existingTargetPref) {
        const allPrefs = await db.preferences.toArray();
        const legacyPref =
          allPrefs.find((p) => p.key.startsWith('app_settings:usr_')) ||
          allPrefs.find((p) => p.key === 'app_settings');
        if (legacyPref) {
          await db.preferences.put({ key: targetPrefKey, value: legacyPref.value });
          migratedRecords++;
        }
      }
    }
  );

  return { migratedProjects, migratedRecords };
}

/**
 * Full bi-directional cloud sync for the authenticated user across projects,
 * chat sessions, ideations, video scripts, analytics audits, and review links.
 */
export async function syncAndPullAllCloudData(): Promise<{
  summary: SyncRunSummary;
  pulledProjects: number;
}> {
  const summary = await syncAllPendingProjects();
  const pulled = await pullProjectsFromCloud();

  await Promise.allSettled([
    loadActiveChatSessions(),
    loadSavedIdeations(),
    listVideoScripts(),
    listSavedAnalyticsAudits(),
    listOwnerReviewLinks(),
  ]);

  return {
    summary,
    pulledProjects: pulled.pulledCount,
  };
}
