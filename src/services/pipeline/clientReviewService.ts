import { db } from '@/services/storage/db';
import { localPrefs } from '@/services/storage/localPrefs';
import { useProjectsStore } from '@/stores/useProjectsStore';
import {
  ensureAnonymousSession,
  getSupabaseClient,
  isSupabaseConfigured,
} from '@/services/supabase/client';
import type {
  ClientReviewCommentRecord,
  ClientReviewDecision,
  ClientReviewLinkRecord,
  ClientReviewSlideSnapshot,
  ClientReviewStatus,
  PipelineStage,
} from '@/types/pipeline';
import type { Project } from '@/types/project';
import { createId } from '@/utils/id';
import { generateSlideThumbnailSvg } from '@/utils/thumbnail';

function isOwnedByActiveUser(ownerId: string | undefined, activeOwnerId: string): boolean {
  if (!ownerId || !activeOwnerId) return false;
  return ownerId === activeOwnerId;
}

function generateShareToken(): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  return `rev_${randomPart}`;
}

export function resolveProjectPipelineStage(project: Project): PipelineStage {
  if (project.pipelineStage) return project.pipelineStage;
  if (project.status === 'ready') return 'approved';
  return 'drafting';
}

export function buildReviewShareUrl(shareToken: string): string {
  if (typeof window === 'undefined') return `/review/${shareToken}`;
  return `${window.location.origin}/review/${shareToken}`;
}

export function buildSlideSnapshotsFromProject(project: Project): ClientReviewSlideSnapshot[] {
  return project.slides.map((slide, index) => ({
    index,
    layout: slide.layout,
    headline: slide.headline,
    body: slide.body,
    supportingText: slide.supportingText,
    background: slide.background,
    svgMarkup: generateSlideThumbnailSvg(slide, project.width, project.height, 420),
  }));
}

async function pushReviewLinkToCloud(record: ClientReviewLinkRecord): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const client = getSupabaseClient();
    const { user } = await ensureAnonymousSession();
    if (!client || !user) return;

    await client.from('client_review_links').upsert(
      {
        id: record.id,
        owner_id: user.id,
        project_id: record.projectId,
        project_title: record.projectTitle,
        brand_name: record.brandName || null,
        platform: record.platform,
        aspect_ratio: record.aspectRatio,
        share_token: record.shareToken,
        review_status: record.reviewStatus,
        is_active: record.isActive,
        allow_comments: record.allowComments,
        slides_snapshot: record.slidesSnapshot,
        caption: record.caption || null,
        hashtags: record.hashtags || [],
        expires_at: record.expiresAt || null,
        last_reviewed_at: record.lastReviewedAt || null,
        created_at: record.createdAt,
        updated_at: record.updatedAt,
      },
      { onConflict: 'id' }
    );
  } catch {
    // Cloud sync optional until migration 012 is applied
  }
}

export async function createOrRefreshReviewLink(
  project: Project,
  options?: { allowComments?: boolean; expiresInDays?: number }
): Promise<ClientReviewLinkRecord> {
  const activeOwnerId = localPrefs.ensureWorkspaceUserId(localPrefs.getDisplayName() || 'Creator');
  const now = new Date().toISOString();

  const existingByProject = (await db.clientReviewLinks.where('projectId').equals(project.id).toArray())
    .find((item) => isOwnedByActiveUser(item.ownerId, activeOwnerId));

  const slidesSnapshot = buildSlideSnapshotsFromProject(project);
  const expiresAt =
    typeof options?.expiresInDays === 'number' && options.expiresInDays > 0
      ? new Date(Date.now() + options.expiresInDays * 24 * 60 * 60 * 1000).toISOString()
      : existingByProject?.expiresAt;

  const record: ClientReviewLinkRecord = existingByProject
    ? {
        ...existingByProject,
        projectTitle: project.title,
        brandName: project.brandSnapshot?.name || existingByProject.brandName,
        platform: project.platform,
        aspectRatio: project.aspectRatio,
        isActive: true,
        allowComments: options?.allowComments ?? existingByProject.allowComments,
        slidesSnapshot,
        caption: project.caption,
        hashtags: project.hashtags,
        expiresAt,
        updatedAt: now,
        syncStatus: isSupabaseConfigured() ? 'synced' : 'local-only',
      }
    : {
        id: createId('crl'),
        ownerId: activeOwnerId,
        projectId: project.id,
        projectTitle: project.title,
        brandName: project.brandSnapshot?.name,
        platform: project.platform,
        aspectRatio: project.aspectRatio,
        shareToken: project.reviewShareToken || generateShareToken(),
        reviewStatus: 'pending',
        isActive: true,
        allowComments: options?.allowComments ?? true,
        slidesSnapshot,
        caption: project.caption,
        hashtags: project.hashtags,
        expiresAt,
        createdAt: now,
        updatedAt: now,
        syncStatus: isSupabaseConfigured() ? 'synced' : 'local-only',
      };

  await db.clientReviewLinks.put(record);
  await pushReviewLinkToCloud(record);
  return record;
}

export async function listOwnerReviewLinks(): Promise<
  Array<{ link: ClientReviewLinkRecord; comments: ClientReviewCommentRecord[] }>
> {
  const activeOwnerId = localPrefs.ensureWorkspaceUserId(localPrefs.getDisplayName() || 'Creator');
  const localLinks = (await db.clientReviewLinks.orderBy('updatedAt').reverse().toArray()).filter((l) =>
    isOwnedByActiveUser(l.ownerId, activeOwnerId)
  );
  const localComments = await db.clientReviewComments.orderBy('createdAt').toArray();

  const linkMap = new Map<string, ClientReviewLinkRecord>();
  for (const link of localLinks) linkMap.set(link.id, link);

  const commentsByLink = new Map<string, ClientReviewCommentRecord[]>();
  for (const comment of localComments) {
    const list = commentsByLink.get(comment.reviewLinkId) || [];
    list.push(comment);
    commentsByLink.set(comment.reviewLinkId, list);
  }

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const { user } = await ensureAnonymousSession();
      if (client && user) {
        const { data: remoteLinks } = await client
          .from('client_review_links')
          .select('*')
          .eq('owner_id', user.id)
          .order('updated_at', { ascending: false })
          .limit(60);

        if (Array.isArray(remoteLinks)) {
          for (const row of remoteLinks) {
            const localExisting = linkMap.get(row.id);
            if (
              !localExisting ||
              new Date(row.updated_at).getTime() >= new Date(localExisting.updatedAt).getTime()
            ) {
              const rec: ClientReviewLinkRecord = {
                id: row.id,
                ownerId: activeOwnerId,
                projectId: row.project_id,
                projectTitle: row.project_title,
                brandName: row.brand_name || undefined,
                platform: row.platform,
                aspectRatio: row.aspect_ratio,
                shareToken: row.share_token,
                reviewStatus: row.review_status,
                isActive: Boolean(row.is_active),
                allowComments: Boolean(row.allow_comments),
                slidesSnapshot: Array.isArray(row.slides_snapshot) ? row.slides_snapshot : [],
                caption: row.caption || undefined,
                hashtags: Array.isArray(row.hashtags) ? row.hashtags : undefined,
                expiresAt: row.expires_at || undefined,
                lastReviewedAt: row.last_reviewed_at || undefined,
                createdAt: row.created_at,
                updatedAt: row.updated_at,
                syncStatus: 'synced',
              };
              linkMap.set(rec.id, rec);
              await db.clientReviewLinks.put(rec);
            }
          }

          const linkIds = Array.from(linkMap.keys());
          if (linkIds.length > 0) {
            const { data: remoteComments } = await client
              .from('client_review_comments')
              .select('id, review_link_id, slide_index, reviewer_name, decision, comment, is_resolved, created_at')
              .eq('owner_id', user.id)
              .in('review_link_id', linkIds)
              .order('created_at', { ascending: true });

            if (Array.isArray(remoteComments)) {
              for (const rc of remoteComments) {
                const cRec: ClientReviewCommentRecord = {
                  id: rc.id,
                  reviewLinkId: rc.review_link_id,
                  slideIndex: rc.slide_index ?? null,
                  reviewerName: rc.reviewer_name,
                  decision: rc.decision,
                  comment: rc.comment,
                  isResolved: Boolean(rc.is_resolved),
                  createdAt: rc.created_at,
                };
                await db.clientReviewComments.put(cRec);
                const list = commentsByLink.get(cRec.reviewLinkId) || [];
                const idx = list.findIndex((x) => x.id === cRec.id);
                if (idx >= 0) list[idx] = cRec;
                else list.push(cRec);
                commentsByLink.set(cRec.reviewLinkId, list);
              }
            }
          }
        }
      }
    } catch {
      // Safe local fallback
    }
  }

  return Array.from(linkMap.values())
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .map((link) => ({
      link,
      comments: (commentsByLink.get(link.id) || []).sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      ),
    }));
}

export async function fetchPublicReviewByToken(token: string): Promise<{
  link: ClientReviewLinkRecord;
  comments: ClientReviewCommentRecord[];
} | null> {
  const cleanToken = token.trim();
  if (!cleanToken) return null;

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      if (client) {
        const { data, error } = await client.rpc('get_client_review_by_token', {
          p_token: cleanToken,
        });
        if (!error && data?.found && data.link) {
          const link: ClientReviewLinkRecord = {
            id: data.link.id,
            ownerId: 'public-client-view',
            projectId: data.link.projectId,
            projectTitle: data.link.projectTitle,
            brandName: data.link.brandName || undefined,
            platform: data.link.platform,
            aspectRatio: data.link.aspectRatio,
            shareToken: data.link.shareToken,
            reviewStatus: data.link.reviewStatus,
            isActive: Boolean(data.link.isActive),
            allowComments: Boolean(data.link.allowComments),
            slidesSnapshot: Array.isArray(data.link.slidesSnapshot) ? data.link.slidesSnapshot : [],
            caption: data.link.caption || undefined,
            hashtags: Array.isArray(data.link.hashtags) ? data.link.hashtags : undefined,
            expiresAt: data.link.expiresAt || undefined,
            lastReviewedAt: data.link.lastReviewedAt || undefined,
            createdAt: data.link.createdAt,
            updatedAt: data.link.updatedAt,
            syncStatus: 'synced',
          };
          const comments: ClientReviewCommentRecord[] = Array.isArray(data.comments)
            ? data.comments
            : [];
          return { link, comments };
        }
      }
    } catch {
      // Fallback to local Dexie lookup below
    }
  }

  const localLink = await db.clientReviewLinks.where('shareToken').equals(cleanToken).first();
  if (!localLink || !localLink.isActive) return null;
  if (localLink.expiresAt && new Date(localLink.expiresAt).getTime() < Date.now()) {
    return null;
  }
  const comments = await db.clientReviewComments
    .where('reviewLinkId')
    .equals(localLink.id)
    .sortBy('createdAt');
  return { link: localLink, comments };
}

export async function submitPublicReviewFeedback(input: {
  token: string;
  reviewerName: string;
  decision: ClientReviewDecision;
  slideIndex: number | null;
  comment: string;
}): Promise<{ comment: ClientReviewCommentRecord; reviewStatus: ClientReviewStatus }> {
  const cleanToken = input.token.trim();
  const cleanName = input.reviewerName.trim() || 'Klien';
  const cleanComment =
    input.comment.trim() ||
    (input.decision === 'approved'
      ? 'Konten disetujui untuk tayang.'
      : input.decision === 'changes_requested'
        ? 'Mohon dilakukan revisi pada catatan berikut.'
        : '');

  if (!cleanComment) {
    throw new Error('Tulis komentar atau catatan revisi terlebih dahulu.');
  }

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      if (client) {
        const { data, error } = await client.rpc('submit_client_review_feedback', {
          p_token: cleanToken,
          p_reviewer_name: cleanName,
          p_decision: input.decision,
          p_slide_index: input.slideIndex,
          p_comment: cleanComment,
        });
        if (!error && data?.ok && data.comment) {
          const remoteComment = data.comment as ClientReviewCommentRecord;
          const nextStatus = data.reviewStatus as ClientReviewStatus;
          const localLink = await db.clientReviewLinks.where('shareToken').equals(cleanToken).first();
          if (localLink) {
            await db.clientReviewComments.put(remoteComment);
            await db.clientReviewLinks.put({
              ...localLink,
              reviewStatus: nextStatus,
              lastReviewedAt: remoteComment.createdAt,
              updatedAt: remoteComment.createdAt,
            });
          }
          return { comment: remoteComment, reviewStatus: nextStatus };
        }
        if (data?.error) {
          throw new Error(String(data.error));
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Link review')) {
        throw err;
      }
      // Fall back to local persistence if offline or migration 012 not applied
    }
  }

  const localLink = await db.clientReviewLinks.where('shareToken').equals(cleanToken).first();
  if (!localLink || !localLink.isActive) {
    throw new Error('Link review tidak ditemukan atau sudah dinonaktifkan.');
  }
  if (input.decision === 'comment' && !localLink.allowComments) {
    throw new Error('Komentar pada link review ini sedang dinonaktifkan.');
  }

  const now = new Date().toISOString();
  const commentRecord: ClientReviewCommentRecord = {
    id: createId('crc'),
    reviewLinkId: localLink.id,
    slideIndex: input.slideIndex,
    reviewerName: cleanName,
    decision: input.decision,
    comment: cleanComment,
    isResolved: false,
    createdAt: now,
  };

  const nextStatus: ClientReviewStatus =
    input.decision === 'approved'
      ? 'approved'
      : input.decision === 'changes_requested'
        ? 'changes_requested'
        : localLink.reviewStatus;

  await db.clientReviewComments.put(commentRecord);
  await db.clientReviewLinks.put({
    ...localLink,
    reviewStatus: nextStatus,
    lastReviewedAt: now,
    updatedAt: now,
  });

  // Automatically sync local project pipeline stage if owned locally
  const localProject = await db.projects.get(localLink.projectId);
  if (localProject && (input.decision === 'approved' || input.decision === 'changes_requested')) {
    await db.projects.put({
      ...localProject,
      pipelineStage: input.decision === 'approved' ? 'approved' : 'revision',
      status: input.decision === 'approved' ? 'ready' : 'in-progress',
      updatedAt: now,
    });
    await useProjectsStore.getState().loadProjects();
  }

  return { comment: commentRecord, reviewStatus: nextStatus };
}

export async function resolveReviewComment(commentId: string, resolved: boolean): Promise<void> {
  const existing = await db.clientReviewComments.get(commentId);
  if (existing) {
    await db.clientReviewComments.put({ ...existing, isResolved: resolved });
  }
  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const { user } = await ensureAnonymousSession();
      if (client && user) {
        await client
          .from('client_review_comments')
          .update({ is_resolved: resolved })
          .eq('id', commentId)
          .eq('owner_id', user.id);
      }
    } catch {
      // Ignore remote sync error
    }
  }
}

export async function toggleReviewLinkActive(linkId: string, isActive: boolean): Promise<void> {
  const existing = await db.clientReviewLinks.get(linkId);
  if (existing) {
    const updated: ClientReviewLinkRecord = {
      ...existing,
      isActive,
      updatedAt: new Date().toISOString(),
    };
    await db.clientReviewLinks.put(updated);
    await pushReviewLinkToCloud(updated);
  }
}
