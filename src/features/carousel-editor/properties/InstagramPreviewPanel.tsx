import { useEffect, useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  Moon,
  MoreHorizontal,
  Send,
  Sun,
} from 'lucide-react';
import { useEditorStore } from '@/stores/useEditorStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { cn } from '@/utils/cn';
import { generateSlideThumbnailSvg } from '@/utils/thumbnail';

export function InstagramPreviewPanel() {
  const project = useEditorStore((s) => s.project);
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex);
  const setActiveSlideIndex = useEditorStore((s) => s.setActiveSlideIndex);
  const displayName = useSettingsStore((s) => s.settings.displayName);

  const [format, setFormat] = useState<'carousel' | 'story'>('carousel');
  const [phoneTheme, setPhoneTheme] = useState<'light' | 'dark'>('light');
  const [liked, setLiked] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);
  const [idx, setIdx] = useState(activeSlideIndex);

  useEffect(() => {
    setIdx(activeSlideIndex);
  }, [activeSlideIndex]);

  if (!project || project.slides.length === 0) return null;

  const safeIdx = Math.max(0, Math.min(project.slides.length - 1, idx));
  const slide = project.slides[safeIdx];
  const thumbUrl = generateSlideThumbnailSvg(slide, project.width, project.height);
  const handle = (project.deckBranding?.footerText || displayName || 'creator')
    .replace(/^@/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._]+/g, '.');

  const isDark = phoneTheme === 'dark';

  const go = (next: number) => {
    const clamped = Math.max(0, Math.min(project.slides.length - 1, next));
    setIdx(clamped);
    setActiveSlideIndex(clamped);
  };

  return (
    <div className="space-y-3">
      {/* Controls */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5 text-[10px]">
          {(['carousel', 'story'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => setFormat(fmt)}
              className={cn(
                'rounded-md px-2 py-1 font-medium capitalize cursor-pointer',
                format === fmt
                  ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                  : 'text-[var(--text-secondary)]'
              )}
            >
              {fmt === 'carousel' ? 'Feed' : 'Story'}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setPhoneTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-1 text-[10px] font-medium text-[var(--text-secondary)] cursor-pointer"
          title="Ubah tema frame HP"
        >
          {isDark ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
          <span>{isDark ? 'Light' : 'Dark'}</span>
        </button>
      </div>

      {/* Phone Mockup */}
      <div
        className={cn(
          'mx-auto w-full max-w-[260px] overflow-hidden rounded-2xl border shadow-md',
          isDark ? 'border-zinc-800 bg-zinc-950 text-zinc-100' : 'border-zinc-200 bg-white text-zinc-900'
        )}
      >
        {/* Top IG Header */}
        <div className="flex items-center justify-between px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-violet-600 text-[10px] font-bold text-white">
              {handle.slice(0, 1).toUpperCase()}
            </span>
            <span className="truncate text-[11px] font-semibold">{handle}</span>
          </div>
          <MoreHorizontal className="h-3.5 w-3.5 opacity-60" />
        </div>

        {/* Media Viewport */}
        <div
          className={cn(
            'relative w-full overflow-hidden bg-zinc-100',
            format === 'story' ? 'aspect-[9/16]' : project.aspectRatio === '1:1' ? 'aspect-square' : 'aspect-[4/5]'
          )}
        >
          <img
            src={thumbUrl}
            alt={`IG Preview Slide ${safeIdx + 1}`}
            className="h-full w-full object-cover"
          />

          <span className="absolute right-2 top-2 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white">
            {safeIdx + 1}/{project.slides.length}
          </span>

          {safeIdx > 0 ? (
            <button
              type="button"
              aria-label="Preview slide sebelumnya"
              onClick={() => go(safeIdx - 1)}
              className="absolute left-1.5 top-1/2 -translate-y-1/2 rounded-full bg-black/55 p-1 text-white hover:bg-black/75 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {safeIdx < project.slides.length - 1 ? (
            <button
              type="button"
              aria-label="Preview slide berikutnya"
              onClick={() => go(safeIdx + 1)}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full bg-black/55 p-1 text-white hover:bg-black/75 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {/* IG Actions & Caption */}
        {format === 'carousel' ? (
          <div className="space-y-1.5 px-3 py-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  aria-label="Like preview"
                  onClick={() => setLiked((v) => !v)}
                  className="cursor-pointer"
                >
                  <Heart className={cn('h-4 w-4', liked && 'fill-rose-500 text-rose-500')} />
                </button>
                <MessageCircle className="h-4 w-4" />
                <Send className="h-4 w-4" />
              </div>

              <div className="flex items-center gap-1">
                {project.slides.slice(0, 7).map((s, i) => (
                  <span
                    key={s.id}
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      i === safeIdx ? 'bg-sky-500' : isDark ? 'bg-zinc-700' : 'bg-zinc-300'
                    )}
                  />
                ))}
              </div>

              <button
                type="button"
                aria-label="Bookmark preview"
                onClick={() => setBookmarked((v) => !v)}
                className="cursor-pointer"
              >
                <Bookmark className={cn('h-4 w-4', bookmarked && 'fill-current')} />
              </button>
            </div>

            <p className="text-[10px] font-semibold">
              {liked ? '1,429' : '1,428'} suka
            </p>
            <p className="line-clamp-2 text-[10px] leading-snug opacity-85">
              <strong className="mr-1">{handle}</strong>
              {project.caption || slide.headline || project.title}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
