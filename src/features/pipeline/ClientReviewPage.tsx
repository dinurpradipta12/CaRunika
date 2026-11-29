import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Send,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Button } from '@/components/common/Button';
import {
  fetchPublicReviewByTokenDetailed,
  submitPublicReviewFeedback,
} from '@/services/pipeline/clientReviewService';
import type {
  ClientReviewCommentRecord,
  ClientReviewDecision,
  ClientReviewLinkRecord,
} from '@/types/pipeline';
import { classifyDeckChannel } from '@/utils/socialTextFormatter';
import { formatRelativeDate } from '@/utils/time';

const REVIEWER_NAME_KEY = 'cozel_client_reviewer_name_v1';

export default function ClientReviewPage() {
  const { token } = useParams<{ token: string }>();

  const [loading, setLoading] = useState(true);
  const [link, setLink] = useState<ClientReviewLinkRecord | null>(null);
  const [loadErrorReason, setLoadErrorReason] = useState<string | null>(null);
  const [comments, setComments] = useState<ClientReviewCommentRecord[]>([]);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [reviewerName, setReviewerName] = useState(() => {
    try {
      return window.localStorage.getItem(REVIEWER_NAME_KEY) || '';
    } catch {
      return '';
    }
  });
  const [targetSlideChoice, setTargetSlideChoice] = useState<string>('0');
  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const { result, errorReason } = await fetchPublicReviewByTokenDetailed(token || '');
        if (!active) return;
        if (result) {
          setLink(result.link);
          setComments(result.comments);
          setLoadErrorReason(null);
        } else {
          setLink(null);
          setLoadErrorReason(errorReason || null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    setTargetSlideChoice(String(activeSlideIdx));
  }, [activeSlideIdx]);

  const handleSubmit = async (decision: ClientReviewDecision) => {
    if (!token || !link) return;
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setSubmitting(true);

    try {
      const name = reviewerName.trim() || 'Klien';
      try {
        window.localStorage.setItem(REVIEWER_NAME_KEY, name);
      } catch {
        // ignore storage error
      }
      const slideIdx = targetSlideChoice === 'all' ? null : Number(targetSlideChoice);
      const result = await submitPublicReviewFeedback({
        token,
        reviewerName: name,
        decision,
        slideIndex: Number.isFinite(slideIdx) ? slideIdx : null,
        comment: commentText,
      });
      setComments((prev) => [...prev, result.comment]);
      setLink({ ...link, reviewStatus: result.reviewStatus, lastReviewedAt: result.comment.createdAt });
      setCommentText('');
      setFeedbackSuccess(
        decision === 'approved'
          ? 'Terima kasih! Konten telah ditandai Disetujui.'
          : decision === 'changes_requested'
            ? 'Catatan revisi terkirim ke tim kreator.'
            : 'Komentar berhasil ditambahkan.'
      );
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Gagal mengirim tanggapan.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--app-background)] p-4">
        <p className="text-sm text-[var(--text-secondary)]">Memuat halaman review klien...</p>
      </div>
    );
  }

  if (!link) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--app-background)] p-6">
        <div className="max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto h-9 w-9 text-[var(--text-muted)]" />
          <h1 className="mt-3 text-base font-bold text-[var(--text-primary)]">
            Link Review Tidak Tersedia
          </h1>
          <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
            {loadErrorReason ||
              'Tautan review ini mungkin sudah dinonaktifkan, kedaluwarsa, atau belum disinkronkan ke cloud.'}
          </p>
        </div>
      </div>
    );
  }

  const slides = link.slidesSnapshot || [];
  const currentSlide = slides[activeSlideIdx] || slides[0];

  const statusPill =
    link.reviewStatus === 'approved'
      ? { label: 'Disetujui Klien', cls: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30' }
      : link.reviewStatus === 'changes_requested'
        ? { label: 'Perlu Revisi', cls: 'bg-rose-500/15 text-rose-700 border-rose-500/30' }
        : { label: 'Menunggu Review Klien', cls: 'bg-amber-500/15 text-amber-700 border-amber-500/30' };

  return (
    <div className="min-h-screen w-full bg-[var(--app-background)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-color)] bg-[var(--surface-primary)]/95 backdrop-blur-md">
        <div className="flex w-full flex-wrap items-center justify-between gap-3 px-3 py-2.5 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo className="h-7 w-7 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-bold text-[var(--text-primary)] sm:text-base">
                  {link.projectTitle}
                </h1>
                {link.brandName ? <Badge>{link.brandName}</Badge> : null}
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Client Review Portal • {link.platform} • {slides.length} Slide ({link.aspectRatio})
              </p>
            </div>
          </div>

          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${statusPill.cls}`}>
            <CheckCircle2 className="h-3.5 w-3.5" />
            {statusPill.label}
          </span>
        </div>
      </header>

      <main className="grid w-full grid-cols-1 gap-4 px-3 py-4 sm:px-5 lg:grid-cols-12">
        {/* Left: Slide Presentation Viewer */}
        <section className="space-y-3 lg:col-span-7">
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge>
                  Slide {activeSlideIdx + 1} / {Math.max(1, slides.length)}
                </Badge>
                {currentSlide ? (
                  <span className="text-[11px] text-[var(--text-muted)]">{currentSlide.layout}</span>
                ) : null}
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={activeSlideIdx <= 0}
                  onClick={() => setActiveSlideIdx((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={activeSlideIdx >= slides.length - 1}
                  onClick={() => setActiveSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {currentSlide ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="md:col-span-7">
                  {(() => {
                    const markup = (currentSlide.svgMarkup || '').trim();
                    const channel = classifyDeckChannel(link.platform);

                    if (markup.startsWith('data:') || markup.startsWith('http') || markup.startsWith('blob:')) {
                      return (
                        <div className="mx-auto w-full max-w-[420px] overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] shadow-xs">
                          <img
                            src={markup}
                            alt={`Preview Slide ${activeSlideIdx + 1}: ${currentSlide.headline}`}
                            className="block h-auto w-full object-contain"
                          />
                        </div>
                      );
                    }

                    if (markup.startsWith('<svg')) {
                      return (
                        <div
                          className="mx-auto w-full max-w-[420px] overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] shadow-xs"
                          dangerouslySetInnerHTML={{ __html: markup }}
                        />
                      );
                    }

                    if (channel === 'threads' || channel === 'linkedin') {
                      return (
                        <div className="mx-auto flex w-full max-w-[420px] flex-col gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-5 shadow-xs">
                          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {link.brandName || link.projectTitle}
                            </span>
                            <span>
                              {channel === 'threads' ? `Post ${activeSlideIdx + 1}/${slides.length}` : 'LinkedIn'}
                            </span>
                          </div>
                          <h2 className="text-base font-bold leading-snug text-[var(--text-primary)]">
                            {currentSlide.headline}
                          </h2>
                          <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-secondary)]">
                            {currentSlide.body}
                          </p>
                        </div>
                      );
                    }

                    return (
                      <div
                        className="flex aspect-[4/5] w-full flex-col justify-center rounded-xl border border-[var(--border-color)] p-6"
                        style={{ backgroundColor: currentSlide.background || '#FFFFFF' }}
                      >
                        <h2 className="text-lg font-bold">{currentSlide.headline}</h2>
                        <p className="mt-2 whitespace-pre-wrap text-sm">{currentSlide.body}</p>
                      </div>
                    );
                  })()}
                </div>

                <div className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/60 p-3.5 md:col-span-5">
                  <div className="space-y-2.5">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Teks Slide {activeSlideIdx + 1}
                      </p>
                      <p className="mt-1 text-sm font-bold text-[var(--text-primary)]">
                        {currentSlide.headline}
                      </p>
                    </div>
                    {currentSlide.supportingText ? (
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          Supporting / CTA
                        </p>
                        <p className="mt-0.5 text-xs font-medium text-[var(--editorial-highlight)]">
                          {currentSlide.supportingText}
                        </p>
                      </div>
                    ) : null}
                    {currentSlide.body ? (
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          Isi / Body
                        </p>
                        <p className="mt-0.5 whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-secondary)]">
                          {currentSlide.body}
                        </p>
                      </div>
                    ) : null}
                  </div>

                  {link.caption ? (
                    <div className="border-t border-[var(--border-color)] pt-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Caption Post
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-xs text-[var(--text-secondary)]">
                        {link.caption}
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Thumbnail Strip */}
            {slides.length > 1 ? (
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                {slides.map((s, idx) => {
                  const slideCommentCount = comments.filter((c) => c.slideIndex === idx && !c.isResolved).length;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveSlideIdx(idx)}
                      className={`relative shrink-0 rounded-xl border px-3 py-1.5 text-left transition-colors cursor-pointer ${
                        idx === activeSlideIdx
                          ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)] font-semibold'
                          : 'border-[var(--border-color)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-elevated)]'
                      }`}
                    >
                      <span className="text-xs text-[var(--text-primary)]">Slide {idx + 1}</span>
                      {slideCommentCount > 0 ? (
                        <span className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">
                          {slideCommentCount}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </section>

        {/* Right: Client Decision & Per-Slide Comments */}
        <aside className="space-y-3 lg:col-span-5">
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Keputusan &amp; Catatan Review
            </h2>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                Nama Reviewer / Klien
                <input
                  type="text"
                  value={reviewerName}
                  onChange={(e) => setReviewerName(e.target.value)}
                  placeholder="Misal: Bu Sari / Tim Marketing"
                  className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
              </label>

              <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                Target Slide
                <select
                  value={targetSlideChoice}
                  onChange={(e) => setTargetSlideChoice(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  <option value="all">Umum (Semua Slide)</option>
                  {slides.map((_, idx) => (
                    <option key={idx} value={String(idx)}>
                      Slide {idx + 1}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
              Catatan / Masukan Revisi
              <textarea
                rows={3}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Tulis catatan revisi atau apresiasi di sini..."
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            </label>

            {feedbackError ? (
              <p className="rounded-lg bg-rose-500/10 px-3 py-1.5 text-xs text-rose-700">
                {feedbackError}
              </p>
            ) : null}
            {feedbackSuccess ? (
              <p className="rounded-lg bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-700">
                {feedbackSuccess}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {link.allowComments ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={submitting}
                  onClick={() => void handleSubmit('comment')}
                >
                  <Send className="h-3.5 w-3.5" />
                  Kirim Komentar
                </Button>
              ) : null}

              <Button
                size="sm"
                variant="secondary"
                disabled={submitting}
                onClick={() => void handleSubmit('changes_requested')}
                className="border-rose-500/35 text-rose-700 hover:bg-rose-500/10"
              >
                Minta Revisi
              </Button>

              <Button
                size="sm"
                disabled={submitting}
                onClick={() => void handleSubmit('approved')}
                className="bg-emerald-600 text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Setujui Konten (Approve)
              </Button>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                <MessageSquare className="h-3.5 w-3.5" />
                Riwayat Feedback ({comments.length})
              </h3>
            </div>

            {comments.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Belum ada catatan. Pilih slide di sebelah kiri lalu kirim komentar atau persetujuan Anda.
              </p>
            ) : (
              <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                {comments.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => {
                      if (typeof c.slideIndex === 'number') setActiveSlideIdx(c.slideIndex);
                    }}
                    className={`rounded-xl border border-[var(--border-color)] p-3 text-xs transition-colors ${
                      typeof c.slideIndex === 'number' ? 'cursor-pointer hover:bg-[var(--surface-secondary)]/60' : ''
                    } ${c.isResolved ? 'opacity-65' : ''}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-[var(--text-primary)]">{c.reviewerName}</span>
                        <Badge>{c.slideIndex !== null ? `Slide ${c.slideIndex + 1}` : 'Umum'}</Badge>
                        {c.decision === 'approved' ? (
                          <Badge className="bg-emerald-500/15 text-emerald-700">Approved</Badge>
                        ) : c.decision === 'changes_requested' ? (
                          <Badge className="bg-rose-500/15 text-rose-700">Revisi</Badge>
                        ) : null}
                      </div>
                      <span className="text-[10px] text-[var(--text-muted)]">
                        {formatRelativeDate(c.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-[var(--text-secondary)]">{c.comment}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
