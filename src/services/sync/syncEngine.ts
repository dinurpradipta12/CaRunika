import {
  BatchDataHelper,
  IdempotencyGuard,
  cloudSyncQueue,
  csrfSecurityGuard,
  globalIdempotencyGuard,
} from '@/lib/infra';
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
  await db.transaction('rw', [db.projects, db.syncMetadata], async () => {
    await db.projects.put(syncedProject);
    await db.syncMetadata.put({
      id: `project_${project.id}`,
      entityType: 'project',
      entityId: project.id,
      localUpdatedAt: project.updatedAt,
      cloudUpdatedAt,
      syncStatus: 'synced',
    });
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
  const marked: Project = { ...project, syncStatus: 'conflict' };
  await db.transaction('rw', [db.syncConflicts, db.projects], async () => {
    await db.syncConflicts.put(conflictRecord);
    await db.projects.put(marked);
  });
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

  return cloudSyncQueue.enqueue(`project:${project.id}`, async () => {
    try {
      const useEdgeSync = import.meta.env.VITE_USE_EDGE_SYNC_PROJECT === 'true';
      if (useEdgeSync) {
        const idempotencyKey = IdempotencyGuard.createKey('sync_project', {
          id: project.id,
          updatedAt: project.updatedAt,
        });
        const { data, error } = await client.functions.invoke('sync-project', {
          body: {
            projectId: project.id,
            expectedCloudUpdatedAt: project.cloudUpdatedAt ?? null,
            localUpdatedAt: project.updatedAt,
            projectData: project,
          },
          headers: csrfSecurityGuard.buildProtectedHeaders({ idempotencyKey }),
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
  });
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

  return globalIdempotencyGuard.dedupeInFlight('sync:allPendingProjects', async () => {
    const activeOwnerId = localPrefs.ensureWorkspaceUserId();
    const projects = await db.projects.toArray();
    const pending = projects.filter(
      (proj) =>
        (!proj.ownerId || proj.ownerId === activeOwnerId) && proj.syncStatus !== 'synced'
    );

    let syncedCount = 0;
    let conflictCount = 0;
    let failedCount = 0;

    const useEdgeSync = import.meta.env.VITE_USE_EDGE_SYNC_PROJECT === 'true';
    const client = getSupabaseClient();
    const user = await getCurrentPermanentUser();

    if (!useEdgeSync && client && user && pending.length > 0) {
      const chunks = BatchDataHelper.chunk(pending, 20);
      const syncedProjectsToPut: Project[] = [];
      const syncMetaToPut: Array<{
        id: string;
        entityType: 'project';
        entityId: string;
        localUpdatedAt: string;
        cloudUpdatedAt: string | null;
        syncStatus: 'synced' | 'failed';
        lastError?: string;
      }> = [];

      for (const batch of chunks) {
        const nowIso = new Date().toISOString();
        const rows = batch.map((project) => ({
          id: project.id,
          owner_id: user.id,
          workspace_key: project.ownerId || activeOwnerId,
          brand_id: project.brandId ?? null,
          title: project.title,
          platform: project.platform || 'Instagram',
          width: project.width,
          height: project.height,
          project_data: project,
          updated_at: nowIso,
        }));

        const { data: upsertedRows, error: upsertError } = await client
          .from('projects')
          .upsert(rows, { onConflict: 'id' })
          .select('id, updated_at');

        if (upsertError) {
          failedCount += batch.length;
          for (const project of batch) {
            syncMetaToPut.push({
              id: `project_${project.id}`,
              entityType: 'project',
              entityId: project.id,
              localUpdatedAt: project.updatedAt,
              cloudUpdatedAt: project.cloudUpdatedAt ?? null,
              syncStatus: 'failed',
              lastError: upsertError.message,
            });
          }
          continue;
        }

        const updatedAtById = new Map(
          (Array.isArray(upsertedRows) ? upsertedRows : []).map((r) => [
            String(r.id),
            String(r.updated_at || nowIso),
          ])
        );

        for (const project of batch) {
          const cloudUpdatedAt = updatedAtById.get(project.id) || nowIso;
          syncedProjectsToPut.push({
            ...project,
            cloudUpdatedAt,
            syncStatus: 'synced',
          });
          syncMetaToPut.push({
            id: `project_${project.id}`,
            entityType: 'project',
            entityId: project.id,
            localUpdatedAt: project.updatedAt,
            cloudUpdatedAt,
            syncStatus: 'synced',
          });
          syncedCount += 1;
        }
      }

      if (syncedProjectsToPut.length > 0 || syncMetaToPut.length > 0) {
        await db.transaction('rw', [db.projects, db.syncMetadata], async () => {
          if (syncedProjectsToPut.length > 0) {
            await db.projects.bulkPut(syncedProjectsToPut);
          }
          if (syncMetaToPut.length > 0) {
            await db.syncMetadata.bulkPut(syncMetaToPut);
          }
        });
      }
    } else {
      for (const proj of pending) {
        const res = await syncProjectToCloud(proj);
        if (res.status === 'synced') syncedCount++;
        else if (res.status === 'conflict') conflictCount++;
        else if (res.status === 'failed') failedCount++;
      }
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
  });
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
    await db.transaction('rw', db.projects, async () => {
      await db.projects.bulkPut([cloudChosen, localDuplicate]);
    });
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

  return globalIdempotencyGuard.dedupeInFlight('sync:pullProjects', async () => {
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

      const validRows = (data as CloudProjectRow[]).filter(
        (row) => Boolean(row?.id && row?.project_data && typeof row.project_data === 'object')
      );
      if (validRows.length === 0) {
        return { pulledCount: 0 };
      }

      const localRecords = await db.projects.bulkGet(validRows.map((r) => r.id));
      const existingLocalItems = localRecords.filter((p): p is Project => Boolean(p));

      const { toPersist } = BatchDataHelper.selectNewerRemoteRecords<Project, CloudProjectRow>(
        existingLocalItems,
        validRows,
        {
          getId: (row) => row.id,
          getUpdatedAtMs: (row) =>
            new Date(row.updated_at || row.project_data?.updatedAt || 0).getTime(),
          shouldAccept: (local, cloudUpdatedMs, localUpdatedMs) =>
            !local || local.syncStatus === 'synced' || cloudUpdatedMs >= localUpdatedMs,
          toLocal: (row) => {
            const cloudProject = row.project_data!;
            return {
              ...cloudProject,
              id: row.id,
              ownerId: activeOwnerId || row.workspace_key || cloudProject.ownerId,
              brandId: row.brand_id ?? cloudProject.brandId ?? null,
              cloudUpdatedAt: row.updated_at || cloudProject.cloudUpdatedAt || new Date().toISOString(),
              syncStatus: 'synced',
            };
          },
        }
      );

      if (toPersist.length > 0) {
        await db.transaction('rw', db.projects, async () => {
          await db.projects.bulkPut(toPersist);
        });
      }

      return { pulledCount: toPersist.length };
    } catch (err) {
      return {
        pulledCount: 0,
        error: err instanceof Error ? err.message : 'Gagal menarik project dari cloud.',
      };
    }
  });
}

/**
 * Deletes a single project from Supabase cloud for the signed-in user.
 */
export async function deleteProjectFromCloud(projectId: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const client = getSupabaseClient();
  if (!client) return;
  const user =
    (await getCurrentPermanentUser()) ||
    (await client.auth.getUser().then((r) => r.data.user).catch(() => null));
  if (!user) return;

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

/**
 * Deletes multiple projects from Supabase cloud in chunks for the signed-in user.
 */
export async function deleteProjectsFromCloud(projectIds: string[]): Promise<void> {
  if (!isSupabaseConfigured() || projectIds.length === 0) return;
  const client = getSupabaseClient();
  if (!client) return;
  const user =
    (await getCurrentPermanentUser()) ||
    (await client.auth.getUser().then((r) => r.data.user).catch(() => null));
  if (!user) return;

  const uniqueIds = Array.from(new Set(projectIds.filter(Boolean)));
  const chunkSize = 50;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    try {
      await client
        .from('projects')
        .delete()
        .in('id', chunk)
        .eq('owner_id', user.id);
    } catch {
      // Non-fatal; local deletion already completed
    }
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
      const [projects, brands, sessions, ideations, audits, reviewLinks, scripts, existingTargetPref, allPrefs] =
        await Promise.all([
          db.projects.toArray(),
          db.brands.toArray(),
          db.chatSessions.toArray(),
          db.ideationBoards.toArray(),
          db.analyticsAudits.toArray(),
          db.clientReviewLinks.toArray(),
          db.videoScripts.toArray(),
          db.preferences.get(`app_settings:${nextOwnerId}`),
          db.preferences.toArray(),
        ]);

      const projectsToPut = projects
        .filter((p) => isLegacyPreAuthOwner(p.ownerId) && p.ownerId !== nextOwnerId)
        .map((p) => ({
          ...p,
          ownerId: nextOwnerId,
          syncStatus: (p.syncStatus === 'local-only' ? 'pending' : p.syncStatus) as Project['syncStatus'],
        }));
      if (projectsToPut.length > 0) {
        await db.projects.bulkPut(projectsToPut);
        migratedProjects = projectsToPut.length;
        migratedRecords += projectsToPut.length;
      }

      const brandsToPut = brands
        .filter((b) => isLegacyPreAuthOwner(b.ownerId) && b.ownerId !== nextOwnerId)
        .map((b) => ({ ...b, ownerId: nextOwnerId }));
      if (brandsToPut.length > 0) {
        await db.brands.bulkPut(brandsToPut);
        migratedRecords += brandsToPut.length;
      }

      const sessionsToPut = sessions
        .filter((s) => isLegacyPreAuthOwner(s.ownerId) && s.ownerId !== nextOwnerId)
        .map((s) => ({
          ...s,
          ownerId: nextOwnerId,
          syncStatus: (s.syncStatus === 'local-only' ? 'pending' : s.syncStatus) as typeof s.syncStatus,
        }));
      if (sessionsToPut.length > 0) {
        await db.chatSessions.bulkPut(sessionsToPut);
        migratedRecords += sessionsToPut.length;
      }

      const boardsToPut = ideations
        .filter((b) => isLegacyPreAuthOwner(b.ownerId) && b.ownerId !== nextOwnerId)
        .map((b) => ({
          ...b,
          ownerId: nextOwnerId,
          syncStatus: (b.syncStatus === 'local-only' ? 'pending' : b.syncStatus) as typeof b.syncStatus,
        }));
      if (boardsToPut.length > 0) {
        await db.ideationBoards.bulkPut(boardsToPut);
        migratedRecords += boardsToPut.length;
      }

      const auditsToPut = audits
        .filter((a) => isLegacyPreAuthOwner(a.ownerId) && a.ownerId !== nextOwnerId)
        .map((a) => ({ ...a, ownerId: nextOwnerId }));
      if (auditsToPut.length > 0) {
        await db.analyticsAudits.bulkPut(auditsToPut);
        migratedRecords += auditsToPut.length;
      }

      const linksToPut = reviewLinks
        .filter((l) => isLegacyPreAuthOwner(l.ownerId) && l.ownerId !== nextOwnerId)
        .map((l) => ({ ...l, ownerId: nextOwnerId }));
      if (linksToPut.length > 0) {
        await db.clientReviewLinks.bulkPut(linksToPut);
        migratedRecords += linksToPut.length;
      }

      const scriptsToPut = scripts
        .filter((s) => isLegacyPreAuthOwner(s.ownerId) && s.ownerId !== nextOwnerId)
        .map((s) => ({
          ...s,
          ownerId: nextOwnerId,
          syncStatus: (s.syncStatus === 'local-only' ? 'pending' : s.syncStatus) as typeof s.syncStatus,
        }));
      if (scriptsToPut.length > 0) {
        await db.videoScripts.bulkPut(scriptsToPut);
        migratedRecords += scriptsToPut.length;
      }

      const targetPrefKey = `app_settings:${nextOwnerId}`;
      if (!existingTargetPref) {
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
  return globalIdempotencyGuard.dedupeInFlight('sync:allCloudData', async () => {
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
  });
}
