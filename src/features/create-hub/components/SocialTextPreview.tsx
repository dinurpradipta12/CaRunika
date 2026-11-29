import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Globe,
  Heart,
  Layers,
  Loader2,
  MessageCircle,
  Moon,
  Plus,
  Repeat2,
  Send,
  Share2,
  Sun,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import type { CanonicalCarouselPayload } from '@/types/ai';
import {
  LINKEDIN_CHAR_LIMIT,
  THREADS_HARD_LIMIT,
  appendEmptyThreadPost,
  formatAllThreadsForCopy,
  payloadToLinkedInText,
  payloadToThreadsPosts,
  removeThreadPost,
  updateLinkedInTextInPayload,
  updateSlideTextInPayload,
} from '@/utils/socialTextFormatter';

const PROFILE_STORAGE_KEY = 'cozel_social_preview_profile_v1';

interface SavedSocialProfile {
  handle: string;
  displayName: string;
  topicLabel: string;
  threadsDark: boolean;
  linkedinDark: boolean;
}

function toDefaultHandle(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 22);
  return clean || 'creator';
}

function loadSavedProfile(defaultDisplayName: string, defaultTopicLabel: string): SavedSocialProfile {
  const fallback: SavedSocialProfile = {
    handle: toDefaultHandle(defaultDisplayName),
    displayName: defaultDisplayName || 'Creator',
    topicLabel: defaultTopicLabel || 'Content Strategist',
    threadsDark: true,
    linkedinDark: false,
  };

  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SavedSocialProfile>;
    return {
      handle: parsed.handle?.trim() || fallback.handle,
      displayName: parsed.displayName?.trim() || fallback.displayName,
      topicLabel: parsed.topicLabel?.trim() || fallback.topicLabel,
      threadsDark: typeof parsed.threadsDark === 'boolean' ? parsed.threadsDark : true,
      linkedinDark: typeof parsed.linkedinDark === 'boolean' ? parsed.linkedinDark : false,
    };
  } catch {
    return fallback;
  }
}

interface AutoGrowTextareaProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
  minRows?: number;
}

function AutoGrowTextarea({
  value,
  onChange,
  placeholder,
  className,
  minRows = 2,
}: AutoGrowTextareaProps) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, minRows * 22)}px`;
  }, [value, minRows]);

  return (
    <textarea
      ref={ref}
      value={value}
      rows={minRows}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        'w-full resize-none overflow-hidden bg-transparent focus:outline-none',
        className
      )}
    />
  );
}

/** Minimal Threads '@' glyph for realistic top-right badge */
function ThreadsGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 192 192"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M141.537 88.988a66.667 66.667 0 0 0-2.518-1.143c-1.482-27.307-16.403-42.94-41.457-43.1h-.34c-14.986 0-27.449 6.396-35.12 18.036l13.779 9.452c5.73-8.695 14.724-10.548 21.348-10.548h.229c8.249.053 14.474 2.452 18.503 7.129 2.932 3.405 4.893 8.111 5.864 14.05-7.314-1.243-15.224-1.626-23.68-1.14-23.82 1.371-39.134 15.264-38.105 34.568.522 9.792 5.4 18.216 13.735 23.719 7.047 4.652 16.124 6.927 25.557 6.412 12.458-.683 22.231-5.436 29.049-14.127 5.178-6.6 8.453-15.153 9.899-25.93 5.937 3.583 10.337 8.298 12.767 13.966 4.132 9.635 4.373 25.468-8.546 38.376-11.319 11.308-24.925 16.2-45.488 16.351-22.809-.169-40.06-7.484-51.275-21.742C35.236 139.966 29.808 120.682 29.605 96c.203-24.682 5.63-43.966 16.133-57.317C56.954 24.425 74.204 17.11 97.013 16.94c22.975.17 40.526 7.52 52.171 21.847 5.71 7.026 10.015 15.86 12.853 26.162l16.147-4.308c-3.44-12.68-8.853-23.606-16.219-32.668C147.036 9.607 125.202.195 97.07 0h-.113C68.882.195 47.292 9.643 32.788 28.08 19.882 44.485 13.224 67.315 13.001 95.932L13 96v.067c.224 28.617 6.882 51.447 19.788 67.854C47.292 182.358 68.882 191.806 96.957 192h.113c24.96-.173 42.554-6.708 57.048-21.189 18.963-18.945 18.392-42.692 12.142-57.27-4.484-10.454-13.033-18.945-24.723-24.553Zm-43.096 40.92c-10.44.588-21.286-4.098-21.82-14.135-.397-7.442 5.296-15.746 22.461-16.735 1.966-.113 3.895-.169 5.79-.169 6.235 0 12.068.606 17.371 1.765-1.978 24.702-13.58 28.713-23.802 29.274Z"
        fill="currentColor"
      />
    </svg>
  );
}

export interface SocialTextPreviewProps {
  mode: 'threads' | 'linkedin';
  payload: CanonicalCarouselPayload | null;
  defaultDisplayName: string;
  defaultTopicLabel?: string;
  onChangePayload: (next: CanonicalCarouselPayload) => void;
  onSaveToDecks?: () => void;
  savingToDecks?: boolean;
  savedDeckId?: string | null;
  onOpenTextEditor?: (id: string) => void;
}

export const SocialTextPreview: React.FC<SocialTextPreviewProps> = ({
  mode,
  payload,
  defaultDisplayName,
  defaultTopicLabel = 'Content Strategist',
  onChangePayload,
  onSaveToDecks,
  savingToDecks = false,
  savedDeckId = null,
  onOpenTextEditor,
}) => {
  const [profile, setProfile] = useState<SavedSocialProfile>(() =>
    loadSavedProfile(defaultDisplayName, defaultTopicLabel)
  );
  const [editingProfile, setEditingProfile] = useState(false);
  const [includeNumbering, setIncludeNumbering] = useState(true);
  const [copiedIndices, setCopiedIndices] = useState<Set<number>>(new Set());
  const [copiedAll, setCopiedAll] = useState(false);
  const [linkedinShowFold, setLinkedinShowFold] = useState(true);
  const [linkedinExpanded, setLinkedinExpanded] = useState(false);
  const [editingLinkedIn, setEditingLinkedIn] = useState(false);

  // Sync default display name / topic only when user hasn't customized yet
  useEffect(() => {
    try {
      if (window.localStorage?.getItem(PROFILE_STORAGE_KEY)) return;
    } catch {
      // ignore storage failure
    }
    setProfile((prev) => ({
      ...prev,
      displayName: defaultDisplayName || prev.displayName,
      handle: toDefaultHandle(defaultDisplayName || prev.displayName),
      topicLabel: defaultTopicLabel || prev.topicLabel,
    }));
  }, [defaultDisplayName, defaultTopicLabel]);

  // Reset copied indicators when payload project changes
  useEffect(() => {
    setCopiedIndices(new Set());
    setCopiedAll(false);
    setLinkedinExpanded(false);
  }, [payload?.project.title, payload?.slides.length]);

  const persistProfile = (next: SavedSocialProfile) => {
    setProfile(next);
    try {
      window.localStorage?.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const threadsPosts = useMemo(() => payloadToThreadsPosts(payload), [payload]);
  const linkedinSummary = useMemo(() => payloadToLinkedInText(payload), [payload]);

  const isDark = mode === 'threads' ? profile.threadsDark : profile.linkedinDark;
  const toggleDarkMode = () => {
    if (mode === 'threads') {
      persistProfile({ ...profile, threadsDark: !profile.threadsDark });
    } else {
      persistProfile({ ...profile, linkedinDark: !profile.linkedinDark });
    }
  };

  const handleCopyText = async (text: string, index?: number) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback silent
    }
    if (typeof index === 'number') {
      setCopiedIndices((prev) => new Set(prev).add(index));
    } else {
      setCopiedAll(true);
      window.setTimeout(() => setCopiedAll(false), 2000);
    }
  };

  const avatarInitials = useMemo(() => {
    const src = (mode === 'threads' ? profile.handle : profile.displayName) || 'C';
    return src.slice(0, 2).toUpperCase();
  }, [mode, profile.displayName, profile.handle]);

  if (!payload || payload.slides.length === 0) {
    return (
      <section
        aria-label={mode === 'threads' ? 'Live preview Threads' : 'Live preview LinkedIn'}
        className="flex flex-1 min-h-0 flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-secondary)]/60 p-6 text-center"
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-muted)]">
          <Layers className="h-4 w-4" />
        </div>
        <div className="max-w-xs space-y-1">
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            {mode === 'threads' ? 'Preview Threads Belum Aktif' : 'Preview LinkedIn Belum Aktif'}
          </p>
          <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
            Minta Cozel Assistant membuatkan script {mode === 'threads' ? 'Threads' : 'LinkedIn'} di chat, pilih ide dari{' '}
            <strong>Content Ideation</strong>, atau switch dari script Carousel yang sudah ada.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label={mode === 'threads' ? 'Live preview Threads' : 'Live preview LinkedIn'}
      className="flex flex-1 min-h-0 flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/65"
    >
      {/* Top Toolbar: Profile Editor, Theme Switch & Batch Copy */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] bg-[var(--surface-primary)]/90 px-3 py-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setEditingProfile((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cs-focus cursor-pointer"
            title="Atur nama / username preview"
          >
            <Edit3 className="h-3 w-3 text-[var(--text-muted)]" />
            <span className="truncate max-w-[145px]">
              {mode === 'threads' ? `@${profile.handle}` : profile.displayName}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label={isDark ? 'Ganti ke tampilan terang' : 'Ganti ke tampilan gelap'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
            title={isDark ? 'Mode Terang' : 'Mode Gelap'}
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {mode === 'threads' ? (
            <>
              {threadsPosts.length > 1 ? (
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={includeNumbering}
                    onChange={(e) => setIncludeNumbering(e.target.checked)}
                    className="h-3 w-3 accent-[var(--accent-color)]"
                  />
                  <span>1/{threadsPosts.length}</span>
                </label>
              ) : null}

              <button
                type="button"
                onClick={() =>
                  void handleCopyText(formatAllThreadsForCopy(threadsPosts, includeNumbering))
                }
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-color)] px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90 cs-focus cursor-pointer"
              >
                {copiedAll ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copiedAll ? 'Semua Tersalin' : 'Salin Semua'}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setLinkedinShowFold((v) => !v);
                  setLinkedinExpanded(false);
                }}
                className={cn(
                  'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors cs-focus cursor-pointer',
                  linkedinShowFold
                    ? 'border-[var(--accent-color)]/40 bg-[var(--accent-color)]/10 text-[var(--accent-color)]'
                    : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                )}
              >
                <span>{linkedinShowFold ? 'Simulasi Lipatan' : 'Teks Penuh'}</span>
              </button>

              <button
                type="button"
                onClick={() => setEditingLinkedIn((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors cs-focus cursor-pointer',
                  editingLinkedIn
                    ? 'border-[var(--accent-color)] bg-[var(--accent-color)]/10 text-[var(--accent-color)]'
                    : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                )}
              >
                <Edit3 className="h-3 w-3" />
                <span>{editingLinkedIn ? 'Selesai Edit' : 'Edit'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyText(linkedinSummary.fullText)}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-color)] px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90 cs-focus cursor-pointer"
              >
                {copiedAll ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copiedAll ? 'Tersalin' : 'Salin Post'}</span>
              </button>
            </>
          )}

          {onSaveToDecks ? (
            <button
              type="button"
              disabled={savingToDecks}
              onClick={onSaveToDecks}
              className={cn(
                'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cs-focus cursor-pointer disabled:opacity-60',
                savedDeckId
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/15'
                  : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]'
              )}
              title="Simpan atau perbarui konten ini di menu Decks"
            >
              {savingToDecks ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : savedDeckId ? (
                <BookmarkCheck className="h-3 w-3" />
              ) : (
                <BookmarkPlus className="h-3 w-3" />
              )}
              <span>{savedDeckId ? 'Di Decks' : 'Simpan ke Decks'}</span>
            </button>
          ) : null}

          {savedDeckId && onOpenTextEditor ? (
            <button
              type="button"
              onClick={() => onOpenTextEditor(savedDeckId)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cs-focus cursor-pointer"
              title="Buka Editor Teks penuh"
            >
              <ExternalLink className="h-3 w-3" />
              <span className="hidden sm:inline">Editor Teks</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Collapsible Profile Customizer */}
      {editingProfile ? (
        <div className="grid shrink-0 grid-cols-1 gap-2 border-b border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-2 text-[11px] sm:grid-cols-3">
          <label className="space-y-0.5">
            <span className="text-[10px] font-medium text-[var(--text-muted)]">Username Threads</span>
            <input
              type="text"
              value={profile.handle}
              onChange={(e) =>
                persistProfile({
                  ...profile,
                  handle: e.target.value.replace(/^@+/, ''),
                })
              }
              placeholder="username"
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs text-[var(--text-primary)]"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] font-medium text-[var(--text-muted)]">Nama LinkedIn</span>
            <input
              type="text"
              value={profile.displayName}
              onChange={(e) => persistProfile({ ...profile, displayName: e.target.value })}
              placeholder="Nama Lengkap"
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs text-[var(--text-primary)]"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] font-medium text-[var(--text-muted)]">
              {mode === 'threads' ? 'Topik / Niche (> ...)' : 'Headline LinkedIn'}
            </span>
            <input
              type="text"
              value={profile.topicLabel}
              onChange={(e) => persistProfile({ ...profile, topicLabel: e.target.value })}
              placeholder="Social Media Specialist"
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs text-[var(--text-primary)]"
            />
          </label>
        </div>
      ) : null}

      {/* Scrollable Preview Canvas (FigJam / Canva Whiteboard style) */}
      <div
        className="cs-scroller flex-1 min-h-0 overflow-y-auto bg-[#f8f9fa] p-3 sm:p-4"
        style={{
          backgroundImage: 'radial-gradient(#d1d5db 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }}
      >
        {mode === 'threads' ? (
          <div
            className={cn(
              'mx-auto max-w-[460px] rounded-2xl border p-4 shadow-sm transition-colors',
              isDark
                ? 'border-[#2b2b2e] bg-[#181818] text-[#f5f5f5]'
                : 'border-[#e4e4e7] bg-white text-[#111827]'
            )}
          >
            {/* Threads Card Header Brand Mark */}
            <div className="mb-3 flex items-center justify-between text-[11px]">
              <span className={isDark ? 'text-[#9a9aa0]' : 'text-[#6b7280]'}>
                Threads Text Preview • {threadsPosts.length} {threadsPosts.length > 1 ? 'cabang' : 'post'}
              </span>
              <ThreadsGlyph className={cn('h-4 w-4', isDark ? 'text-[#f5f5f5]' : 'text-[#111111]')} />
            </div>

            <div className="space-y-0">
              {threadsPosts.map((post, idx) => {
                const hasNext = idx < threadsPosts.length - 1;
                const isCopied = copiedIndices.has(idx);
                return (
                  <div key={post.id} className="relative flex gap-3 pb-3">
                    {/* Left Avatar + Vertical Branch Connector Line */}
                    <div className="flex shrink-0 flex-col items-center">
                      <div
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold select-none',
                          isDark
                            ? 'bg-gradient-to-br from-[#30323a] to-[#1f2024] text-[#f5f5f5] ring-1 ring-white/10'
                            : 'bg-gradient-to-br from-[#e2e8f0] to-[#cbd5e1] text-[#0f172a]'
                        )}
                      >
                        {avatarInitials}
                      </div>
                      {hasNext ? (
                        <div
                          aria-hidden="true"
                          className={cn(
                            'mt-1.5 w-[2px] flex-1 rounded-full min-h-[24px]',
                            isDark ? 'bg-[#333336]' : 'bg-[#d4d4d8]'
                          )}
                        />
                      ) : null}
                    </div>

                    {/* Right Post Body */}
                    <div className="min-w-0 flex-1 pb-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1 text-[13px] leading-tight">
                          <span className="font-semibold">
                            {profile.handle || 'creator'}
                          </span>
                          {idx === 0 && profile.topicLabel.trim() ? (
                            <span
                              className={cn(
                                'text-[12px] font-medium',
                                isDark ? 'text-[#a1a1aa]' : 'text-[#64748b]'
                              )}
                            >
                              &gt; {profile.topicLabel}
                            </span>
                          ) : null}
                          <span className={cn('text-[11px]', isDark ? 'text-[#737378]' : 'text-[#94a3b8]')}>
                            • 2m
                          </span>
                        </div>

                        <span
                          className={cn(
                            'rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums',
                            post.isOverLimit
                              ? 'bg-red-500/20 text-red-400'
                              : post.isNearLimit
                                ? 'bg-amber-500/20 text-amber-400'
                                : isDark
                                  ? 'bg-white/5 text-[#8e8e93]'
                                  : 'bg-slate-100 text-slate-500'
                          )}
                        >
                          {post.charCount}/{THREADS_HARD_LIMIT}
                        </span>
                      </div>

                      {/* Pure Text Editable Content (No Photo) */}
                      <div className="mt-1.5">
                        <AutoGrowTextarea
                          value={post.text}
                          minRows={2}
                          placeholder={`Tulis isi cabang thread #${idx + 1}...`}
                          onChange={(nextVal) =>
                            onChangePayload(updateSlideTextInPayload(payload, idx, nextVal))
                          }
                          className={cn(
                            'text-[13.5px] leading-[1.48] tracking-[-0.005em]',
                            isDark
                              ? 'text-[#f3f3f4] placeholder:text-[#6e6e73]'
                              : 'text-[#18181b] placeholder:text-slate-400'
                          )}
                        />
                      </div>

                      {post.isOverLimit ? (
                        <p className="mt-1 text-[10.5px] font-medium text-red-400">
                          Melebihi batas {THREADS_HARD_LIMIT} karakter Threads ({post.charCount - THREADS_HARD_LIMIT} karakter berlebih). Ringkas atau pecah ke cabang bawah.
                        </p>
                      ) : null}

                      {/* Decorative Threads Icons + Action Copy/Delete Row */}
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <div
                          className={cn(
                            'flex items-center gap-3.5',
                            isDark ? 'text-[#9e9ea4]' : 'text-[#64748b]'
                          )}
                        >
                          <Heart className="h-3.5 w-3.5" />
                          <MessageCircle className="h-3.5 w-3.5" />
                          <Repeat2 className="h-3.5 w-3.5" />
                          <Send className="h-3.5 w-3.5" />
                        </div>

                        <div className="flex items-center gap-1.5">
                          {threadsPosts.length > 1 ? (
                            <button
                              type="button"
                              aria-label={`Hapus cabang ${idx + 1}`}
                              onClick={() => onChangePayload(removeThreadPost(payload, idx))}
                              className={cn(
                                'inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors cursor-pointer',
                                isDark
                                  ? 'text-[#8e8e93] hover:bg-white/10 hover:text-red-400'
                                  : 'text-slate-400 hover:bg-slate-100 hover:text-red-600'
                              )}
                              title="Hapus cabang ini"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => void handleCopyText(post.text, idx)}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                              isCopied
                                ? 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/40'
                                : isDark
                                  ? 'bg-white/10 text-[#f5f5f5] hover:bg-white/15'
                                  : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                            )}
                          >
                            {isCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                            <span>
                              {isCopied
                                ? 'Sudah disalin'
                                : threadsPosts.length > 1
                                  ? `Salin #${idx + 1}`
                                  : 'Salin Teks'}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div
              className={cn(
                'mt-1 border-t border-dashed pt-2.5',
                isDark ? 'border-white/10' : 'border-slate-200'
              )}
            >
              <button
                type="button"
                onClick={() => onChangePayload(appendEmptyThreadPost(payload))}
                className={cn(
                  'inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed py-1.5 text-[11px] font-medium transition-colors cursor-pointer',
                  isDark
                    ? 'border-[#343438] text-[#b4b4ba] hover:border-[#52525b] hover:bg-white/5'
                    : 'border-slate-300 text-slate-600 hover:border-slate-400 hover:bg-slate-50'
                )}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Cabang Thread</span>
              </button>
            </div>
          </div>
        ) : (
          /* LinkedIn Single Post Preview with Fold Simulation */
          <div
            className={cn(
              'mx-auto max-w-[490px] rounded-2xl border shadow-sm transition-colors',
              isDark
                ? 'border-[#2f3339] bg-[#1b1f23] text-[#e9eaec]'
                : 'border-[#e0dfdc] bg-white text-[#191919]'
            )}
          >
            {/* LinkedIn Profile Header */}
            <div className="flex items-start gap-2.5 p-4 pb-2.5">
              <div
                className={cn(
                  'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xs font-bold select-none',
                  isDark
                    ? 'bg-[#2c333a] text-[#e9eaec]'
                    : 'bg-[#0a66c2]/15 text-[#0a66c2]'
                )}
              >
                {avatarInitials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-[13.5px] font-semibold">
                    {profile.displayName || 'Creator'}
                  </p>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums',
                      linkedinSummary.wordCount >= 180 && linkedinSummary.wordCount <= 350
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : isDark
                          ? 'bg-white/5 text-[#9ca3af]'
                          : 'bg-slate-100 text-slate-600'
                    )}
                  >
                    {linkedinSummary.wordCount} kata • {linkedinSummary.charCount}/{LINKEDIN_CHAR_LIMIT}
                  </span>
                </div>
                <p className={cn('truncate text-[11px]', isDark ? 'text-[#9ca3af]' : 'text-[#666666]')}>
                  {profile.topicLabel || 'Social Media Specialist & Growth Strategist'}
                </p>
                <p
                  className={cn(
                    'mt-0.5 inline-flex items-center gap-1 text-[10.5px]',
                    isDark ? 'text-[#8b949e]' : 'text-[#666666]'
                  )}
                >
                  <span>2j •</span>
                  <Globe className="h-3 w-3" />
                </p>
              </div>
            </div>

            {/* LinkedIn Post Body (Text-Only + Fold Check or Direct Edit) */}
            <div className="px-4 py-1.5">
              {editingLinkedIn ? (
                <AutoGrowTextarea
                  value={linkedinSummary.fullText}
                  minRows={8}
                  placeholder="Tulis atau edit post LinkedIn di sini..."
                  onChange={(nextVal) =>
                    onChangePayload(updateLinkedInTextInPayload(payload, nextVal))
                  }
                  className={cn(
                    'rounded-xl border p-2.5 text-[13px] leading-[1.55]',
                    isDark
                      ? 'border-[#383e46] bg-[#14171a] text-[#f3f4f6]'
                      : 'border-slate-200 bg-slate-50/70 text-[#191919]'
                  )}
                />
              ) : (
                <div className="text-[13.5px] leading-[1.55] whitespace-pre-wrap break-words">
                  {linkedinShowFold && !linkedinExpanded && linkedinSummary.hasFold ? (
                    <>
                      <span>{linkedinSummary.previewFoldText}</span>{' '}
                      <button
                        type="button"
                        onClick={() => setLinkedinExpanded(true)}
                        className={cn(
                          'font-semibold hover:underline cursor-pointer',
                          isDark ? 'text-[#9ca3af]' : 'text-[#666666]'
                        )}
                      >
                        ...selengkapnya
                      </button>
                    </>
                  ) : (
                    <>
                      <span>{linkedinSummary.fullText}</span>
                      {linkedinShowFold && linkedinSummary.hasFold ? (
                        <button
                          type="button"
                          onClick={() => setLinkedinExpanded(false)}
                          className={cn(
                            'mt-2 block text-[11px] font-medium hover:underline cursor-pointer',
                            isDark ? 'text-[#9ca3af]' : 'text-[#666666]'
                          )}
                        >
                          Tutup ke lipatan awal
                        </button>
                      ) : null}
                    </>
                  )}
                </div>
              )}

              {linkedinSummary.charCount > LINKEDIN_CHAR_LIMIT ? (
                <p className="mt-2 text-[11px] font-medium text-red-400">
                  Melebihi batas {LINKEDIN_CHAR_LIMIT} karakter LinkedIn ({linkedinSummary.charCount - LINKEDIN_CHAR_LIMIT} karakter berlebih).
                </p>
              ) : null}
            </div>

            {/* LinkedIn Footer Reaction Bar */}
            <div
              className={cn(
                'mt-3 flex items-center justify-between border-t px-4 py-2.5 text-[11px] font-medium',
                isDark ? 'border-[#2f3339] text-[#9ca3af]' : 'border-[#ebebeb] text-[#666666]'
              )}
            >
              <span className="inline-flex items-center gap-1">
                <ThumbsUp className="h-3.5 w-3.5" />
                <span>Suka</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <MessageCircle className="h-3.5 w-3.5" />
                <span>Komentar</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Repeat2 className="h-3.5 w-3.5" />
                <span>Posting ulang</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Share2 className="h-3.5 w-3.5" />
                <span>Kirim</span>
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
