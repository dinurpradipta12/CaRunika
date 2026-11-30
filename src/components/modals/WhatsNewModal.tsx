import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BellOff,
  ChevronLeft,
  ChevronRight,
  Megaphone,
  Sparkles,
  X,
} from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Button } from '@/components/common/Button';
import { FormattedChatText } from '@/components/chat/ChatMessageContent';
import {
  ANNOUNCEMENT_CATEGORY_META,
  fetchPublicActiveAnnouncement,
  getVisibleAnnouncementItems,
  markBroadcastDismissedForSession,
  markBroadcastSeen,
  muteBroadcastPermanently,
  shouldShowAnnouncementToUser,
  WHATS_NEW_PREVIEW_EVENT,
  WHATS_NEW_UPDATED_EVENT,
  type WhatsNewBroadcastConfig,
} from '@/services/admin/announcementService';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { cn } from '@/utils/cn';

const POP_OUT_MS = 180;

export function WhatsNewModal() {
  const onboardingCompleted = useSettingsStore((s) => s.settings.onboardingCompleted);

  const [config, setConfig] = useState<WhatsNewBroadcastConfig | null>(null);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [isPreview, setIsPreview] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const closeTimerRef = useRef<number | null>(null);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearCloseTimer(), [clearCloseTimer]);

  const checkBroadcast = useCallback(async () => {
    if (!onboardingCompleted) return;
    const active = await fetchPublicActiveAnnouncement();
    if (!active) {
      setOpen((prevOpen) => (isPreview ? prevOpen : false));
      return;
    }
    if (shouldShowAnnouncementToUser(active)) {
      clearCloseTimer();
      setClosing(false);
      setConfig(active);
      setActiveIdx(0);
      setIsPreview(false);
      setOpen(true);
    }
  }, [onboardingCompleted, isPreview, clearCloseTimer]);

  useEffect(() => {
    void checkBroadcast();
    const intervalId = window.setInterval(() => {
      void checkBroadcast();
    }, 60_000);
    const onFocus = () => {
      void checkBroadcast();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
    };
  }, [checkBroadcast]);

  // Listen for Admin local preview & console test script events without touching other users
  useEffect(() => {
    const onPreview = (event: Event) => {
      const detail = (event as CustomEvent<WhatsNewBroadcastConfig>).detail;
      if (!detail || !Array.isArray(detail.items) || getVisibleAnnouncementItems(detail.items).length === 0) return;
      clearCloseTimer();
      setClosing(false);
      setConfig(detail);
      setActiveIdx(0);
      setIsPreview(true);
      setOpen(true);
    };

    const onUpdated = (event: Event) => {
      const detail = (event as CustomEvent<WhatsNewBroadcastConfig>).detail;
      if (!detail || !detail.isActive) {
        setOpen(false);
        setClosing(false);
        setConfig(null);
        return;
      }
      if (onboardingCompleted && shouldShowAnnouncementToUser(detail)) {
        clearCloseTimer();
        setClosing(false);
        setConfig(detail);
        setActiveIdx(0);
        setIsPreview(false);
        setOpen(true);
      }
    };

    window.addEventListener(WHATS_NEW_PREVIEW_EVENT, onPreview);
    window.addEventListener(WHATS_NEW_UPDATED_EVENT, onUpdated);
    return () => {
      window.removeEventListener(WHATS_NEW_PREVIEW_EVENT, onPreview);
      window.removeEventListener(WHATS_NEW_UPDATED_EVENT, onUpdated);
    };
  }, [onboardingCompleted, clearCloseTimer]);

  const visibleItems = config ? getVisibleAnnouncementItems(config.items) : [];
  if (!open || !config || visibleItems.length === 0) return null;

  const safeIdx = Math.min(activeIdx, visibleItems.length - 1);
  const currentItem = visibleItems[safeIdx];
  const catStyle = ANNOUNCEMENT_CATEGORY_META[currentItem.category] || ANNOUNCEMENT_CATEGORY_META.feature;

  const triggerClose = (options?: { muteForever?: boolean }) => {
    if (closing) return;
    if (!isPreview && config.broadcastId) {
      markBroadcastDismissedForSession(config.broadcastId);
      markBroadcastSeen(config.broadcastId);
      if (options?.muteForever) {
        muteBroadcastPermanently(config.broadcastId);
      }
    }

    setClosing(true);
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setOpen(false);
      setClosing(false);
      setIsPreview(false);
    }, POP_OUT_MS);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={config.title || "What's New in Cozel"}
      onClick={(e) => {
        if (e.target === e.currentTarget) triggerClose();
      }}
      className={cn(
        'fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 sm:p-5 backdrop-blur-xs',
        closing ? 'cs-backdrop-out' : 'cs-backdrop-in'
      )}
    >
      {/* 2 Separated Cards Container: Card 1 (Sidebar List) + Card 2 (Feature Details) */}
      <div
        className={cn(
          'flex max-h-[88vh] w-full max-w-4xl flex-col gap-3 md:flex-row md:items-stretch',
          closing ? 'cs-modal-pop-out' : 'cs-modal-pop-in'
        )}
      >
        {/* Card 1: Separated Sidebar Card containing Broadcast Header & List of Updates */}
        <aside className="flex w-full shrink-0 flex-col overflow-hidden rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xl md:w-64 lg:w-72">
          <div
            style={{
              background:
                'linear-gradient(145deg, color-mix(in srgb, var(--accent-soft) 92%, #FFFFFF) 0%, var(--surface-primary) 85%)',
            }}
            className="border-b border-[var(--border-color)] p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] shadow-2xs">
                  <BrandLogo className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.15em] text-[var(--editorial-highlight)]">
                    <Megaphone className="h-2.5 w-2.5" />
                    Official Notice
                  </span>
                  <h2 className="truncate text-sm font-bold leading-tight text-[var(--text-primary)]">
                    {config.title || "What's New in Cozel"}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                aria-label="Tutup pengumuman"
                onClick={() => triggerClose()}
                className="rounded-lg p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] md:hidden cs-focus cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {config.versionTag ? (
                <span className="rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-primary)]">
                  {config.versionTag}
                </span>
              ) : null}
              {isPreview ? (
                <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                  Preview Lokal
                </span>
              ) : null}
            </div>

            {config.subtitle ? (
              <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {config.subtitle}
              </p>
            ) : null}
          </div>

          {/* Clickable Sidebar Item List */}
          <div className="cs-scroller flex-1 space-y-1.5 overflow-y-auto p-2.5 max-h-40 md:max-h-none">
            <p className="px-2 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Daftar Update ({visibleItems.length})
            </p>
            {visibleItems.map((item, idx) => {
              const active = idx === safeIdx;
              const itemCat =
                ANNOUNCEMENT_CATEGORY_META[item.category] || ANNOUNCEMENT_CATEGORY_META.feature;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={cn(
                    'group flex w-full items-start gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition-all cs-focus cursor-pointer',
                    active
                      ? 'border-[var(--accent-color)]/50 bg-[var(--accent-soft)] shadow-2xs'
                      : 'border-transparent bg-transparent hover:border-[var(--border-color)] hover:bg-[var(--surface-secondary)]/70'
                  )}
                >
                  <span
                    style={{
                      backgroundColor: active ? undefined : itemCat.bg,
                      color: active ? undefined : itemCat.color,
                    }}
                    className={cn(
                      'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                      active
                        ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                        : 'border border-black/10'
                    )}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span
                      className={cn(
                        'block line-clamp-2 text-xs leading-snug',
                        active
                          ? 'font-semibold text-[var(--text-primary)]'
                          : 'font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]'
                      )}
                    >
                      {item.title || `Update #${idx + 1}`}
                    </span>
                    <span className="mt-0.5 block text-[10px] text-[var(--text-muted)]">
                      {itemCat.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Card 2: Separated Feature Detail Card + Clean 1-Row Footer */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xl">
          {/* Card 2 Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-color)] px-5 py-3.5">
            <span
              style={{
                backgroundColor: catStyle.bg,
                borderColor: catStyle.border,
                color: catStyle.color,
              }}
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
            >
              <Sparkles className="h-3 w-3" />
              {catStyle.label}
            </span>

            <button
              type="button"
              aria-label="Tutup pengumuman"
              onClick={() => triggerClose()}
              className="hidden rounded-xl p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] md:inline-flex cs-focus cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Card 2 Body: Image + Feature Details */}
          <div className="cs-scroller flex-1 space-y-4 overflow-y-auto p-5">
            {currentItem.imageUrl ? (
              <div className="overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]">
                <img
                  src={currentItem.imageUrl}
                  alt={currentItem.title || "What's New preview"}
                  className="max-h-72 w-full object-contain bg-black/5"
                />
              </div>
            ) : null}

            <div className="space-y-2.5">
              <h3 className="text-base sm:text-lg font-bold leading-snug text-[var(--text-primary)]">
                {currentItem.title}
              </h3>

              {currentItem.description ? (
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-4 text-xs sm:text-[13px] leading-relaxed text-[var(--text-primary)]">
                  <FormattedChatText text={currentItem.description} />
                </div>
              ) : null}
            </div>
          </div>

          {/* Card 2 Footer: Neat Single-Row Layout (No CTA Button) */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--border-color)] bg-[var(--surface-secondary)]/50 px-4 py-3">
            {visibleItems.length > 1 ? (
              <div className="flex items-center gap-1">
                <Button
                  size="xs"
                  variant="outline"
                  aria-label="Item sebelumnya"
                  disabled={safeIdx === 0 || closing}
                  onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <span className="px-1.5 font-mono text-[11px] font-semibold text-[var(--text-muted)] whitespace-nowrap">
                  {safeIdx + 1} / {visibleItems.length}
                </span>
                <Button
                  size="xs"
                  variant="outline"
                  aria-label="Item berikutnya"
                  disabled={safeIdx >= visibleItems.length - 1 || closing}
                  onClick={() => setActiveIdx((i) => Math.min(visibleItems.length - 1, i + 1))}
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : (
              <span className="truncate text-[11px] text-[var(--text-muted)]">
                Cozel Update
              </span>
            )}

            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                size="xs"
                variant="ghost"
                disabled={closing}
                onClick={() => triggerClose({ muteForever: true })}
                className="whitespace-nowrap text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <BellOff className="h-3.5 w-3.5" />
                <span>Jangan munculkan lagi</span>
              </Button>

              <Button
                size="sm"
                variant="primary"
                disabled={closing}
                onClick={() => triggerClose()}
                className="whitespace-nowrap"
              >
                <span>Mengerti</span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
