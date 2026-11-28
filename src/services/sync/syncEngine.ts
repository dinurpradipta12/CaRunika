import { syncPendingChatSessionsToCloud } from '@/services/chat/chatSessionService';
import { db, type SyncConflictRecord } from '@/services/storage/db';
import { localPrefs } from '@/services/storage/localPrefs';
import { ensureAnonymousSession, getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';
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

  const { user, error: authErr } = await ensureAnonymousSession();
  if (!user) {
    return { status: 'failed', error: authErr || 'Anonymous Supabase session unavailable' };
  }

  try {
    const { data, error } = await client.functions.invoke('sync-project', {
      body: {
        projectId: project.id,
        expectedCloudUpdatedAt: project.cloudUpdatedAt ?? null,
        localUpdatedAt: project.updatedAt,
        projectData: project,
      },
    });

    if (error) {
      if (!isEdgeFunctionUnavailableError(error.message)) {
        return { status: 'failed', error: error.message };
      }

      // Fallback to direct owner-scoped RLS table upsert when Edge Functions are not deployed yet.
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

      const fallbackUpdatedAt =
        (upserted?.updated_at as string | undefined) || nowIso;
      const syncedProject = await persistSyncedProject(project, fallbackUpdatedAt);
      return { status: 'synced', updatedProject: syncedProject };
    }

    if (data?.conflict && data?.cloudProject) {
      return await persistSyncConflict(project, data.cloudProject as Project);
    }

    const cloudUpdatedAt = (data?.cloudUpdatedAt as string) || new Date().toISOString();
    const syncedProject = await persistSyncedProject(project, cloudUpdatedAt);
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
