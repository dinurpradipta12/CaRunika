import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  MessageSquare,
  Power,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ModalDialog } from '@/components/modals/ModalDialog';
import {
  buildReviewShareUrl,
  createOrRefreshReviewLink,
  listOwnerReviewLinks,
  resolveReviewComment,
  toggleReviewLinkActive,
} from '@/services/pipeline/clientReviewService';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { ClientReviewCommentRecord, ClientReviewLinkRecord } from '@/types/pipeline';
import type { Project } from '@/types/project';
import { formatRelativeDate } from '@/utils/time';

export function ClientReviewShareModal({
  project,
  open,
  onClose,
}: {
  project: Project | null;
  open: boolean;
  onClose: () => void;
}) {
  const updateProjectPipeline = useProjectsStore((s) => s.updateProjectPipeline);
  const pushToast = useToastStore((s) => s.pushToast);

  const [linkRecord, setLinkRecord] = useState<ClientReviewLinkRecord | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [comments, setComments] = useState<ClientReviewCommentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const refreshData = async (targetProject: Project) => {
    setLoading(true);
    try {
      const created = await createOrRefreshReviewLink(targetProject);
      setLinkRecord(created);
      setCloudError(created.cloudSyncError || null);
      await updateProjectPipeline(targetProject.id, {
        reviewShareToken: created.shareToken,
        pipelineStage:
          targetProject.pipelineStage && targetProject.pipelineStage !== 'idea' && targetProject.pipelineStage !== 'drafting'
            ? targetProject.pipelineStage
            : 'client_review',
      });
      const all = await listOwnerReviewLinks();
      const match = all.find((x) => x.link.id === created.id);
      setComments(match?.comments || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && project) {
      void refreshData(project);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, project?.id]);

  if (!project) return null;

  const shareUrl = linkRecord ? buildReviewShareUrl(linkRecord.shareToken) : '';

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard?.writeText(shareUrl);
    } catch {
      // ignore clipboard fallback
    }
    setCopied(true);
    pushToast({
      title: 'Link Review Klien disalin',
      description: 'Klien dapat membuka, memberi komentar per slide, atau langsung Approve tanpa login.',
      variant: 'success',
    });
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleToggleActive = async () => {
    if (!linkRecord) return;
    const nextState = !linkRecord.isActive;
    await toggleReviewLinkActive(linkRecord.id, nextState);
    setLinkRecord({ ...linkRecord, isActive: nextState });
    pushToast({
      title: nextState ? 'Link Review diaktifkan' : 'Link Review dinonaktifkan',
      variant: 'info',
    });
  };

  const handleResolveComment = async (c: ClientReviewCommentRecord) => {
    const next = !c.isResolved;
    await resolveReviewComment(c.id, next);
    setComments((prev) => prev.map((x) => (x.id === c.id ? { ...x, isResolved: next } : x)));
  };

  const statusBadge =
    linkRecord?.reviewStatus === 'approved'
      ? { label: 'Disetujui Klien', cls: 'bg-emerald-500/12 text-emerald-700 border-emerald-500/30' }
      : linkRecord?.reviewStatus === 'changes_requested'
        ? { label: 'Perlu Revisi', cls: 'bg-rose-500/12 text-rose-700 border-rose-500/30' }
        : { label: 'Menunggu Review', cls: 'bg-amber-500/12 text-amber-700 border-amber-500/30' };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Bagikan Link Review Klien"
      description="Kirim tautan khusus agar klien bisa memeriksa seluruh slide, menulis komentar per slide, dan menekan Approve atau Minta Revisi tanpa login."
      maxWidthClass="w-full max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Tutup
          </Button>
          {shareUrl ? (
            <Button onClick={() => void handleCopy()}>
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Link Disalin' : 'Salin Link Review'}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{project.title}</p>
            <p className="text-[11px] text-[var(--text-muted)]">
              {project.slides.length} slide • {project.platform}
              {project.brandSnapshot?.name ? ` • ${project.brandSnapshot.name}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusBadge.cls}`}>
              <CheckCircle2 className="h-3 w-3" />
              {statusBadge.label}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              URL Portal Review Klien
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={loading}
                onClick={() => void refreshData(project)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
                Sync Snapshot
              </button>
              {linkRecord ? (
                <button
                  type="button"
                  onClick={() => void handleToggleActive()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
                >
                  <Power className="h-3 w-3" />
                  {linkRecord.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2">
              <Link2 className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              <input
                type="text"
                readOnly
                value={shareUrl || 'Membuat tautan review...'}
                className="w-full bg-transparent text-xs text-[var(--text-primary)] focus:outline-none"
              />
            </div>
            {shareUrl ? (
              <a
                href={shareUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka
              </a>
            ) : null}
          </div>
          {linkRecord && !linkRecord.isActive ? (
            <p className="text-[11px] text-[var(--danger-color)]">
              Tautan sedang nonaktif. Aktifkan kembali agar klien dapat membuka halaman review.
            </p>
          ) : null}

          {linkRecord ? (
            linkRecord.syncStatus === 'synced' ? (
              <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-700">
                ✓ Tersinkron ke Cloud — siap dibuka di browser lain atau HP klien.
              </p>
            ) : (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800">
                ⚠ Belum tersinkron ke Cloud ({cloudError || 'mode lokal saja'}). Link hanya bisa dibuka di browser ini sampai Supabase siap &amp; klik <strong>Sync Snapshot</strong>.
              </p>
            )
          ) : null}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
              <MessageSquare className="h-3.5 w-3.5" />
              Komentar &amp; Catatan Klien ({comments.length})
            </span>
          </div>

          {comments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-color)] px-3.5 py-4 text-center text-xs text-[var(--text-muted)]">
              Belum ada masukan dari klien. Komentar atau persetujuan klien akan muncul otomatis di sini dan di halaman Content Pipeline.
            </div>
          ) : (
            <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
              {comments.map((c) => (
                <div
                  key={c.id}
                  className={`rounded-xl border p-2.5 text-xs ${
                    c.isResolved
                      ? 'border-[var(--border-color)] bg-[var(--surface-secondary)]/50 opacity-70'
                      : 'border-[var(--border-color)] bg-[var(--surface-primary)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-[var(--text-primary)]">{c.reviewerName}</span>
                      <Badge>
                        {c.slideIndex !== null ? `Slide ${c.slideIndex + 1}` : 'Umum'}
                      </Badge>
                      {c.decision === 'approved' ? (
                        <Badge className="bg-emerald-500/15 text-emerald-700">Approve</Badge>
                      ) : c.decision === 'changes_requested' ? (
                        <Badge className="bg-rose-500/15 text-rose-700">Minta Revisi</Badge>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-[var(--text-muted)]">
                        {formatRelativeDate(c.createdAt)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleResolveComment(c)}
                        className="text-[11px] font-medium text-[var(--editorial-highlight)] hover:underline cursor-pointer"
                      >
                        {c.isResolved ? 'Buka Lagi' : 'Tandai Selesai'}
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-[12px] text-[var(--text-secondary)]">
                    {c.comment}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
