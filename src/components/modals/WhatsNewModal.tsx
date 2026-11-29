import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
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
  const navigate = useNavigate();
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
      // Stop broadcast immediately closes modal unless currently previewing locally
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
      if (!detail || !Array.isArray(detail.items) || detail.items.length === 0) return;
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

  if (!open || !config || config.items.length === 0) return null;

  const safeIdx = Math.min(activeIdx, config.items.length - 1);
  const currentItem = config.items[safeIdx];
  const catStyle = ANNOUNCEMENT_CATEGORY_META[currentItem.category] || ANNOUNCEMENT_CATEGORY_META.feature;

  const triggerClose = (options?: { muteForever?: boolean; afterClose?: () => void }) => {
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
      options?.afterClose?.();
    }, POP_OUT_MS);
  };

  const handleCta = () => {
    const url = currentItem.ctaUrl?.trim();
    triggerClose({
      afterClose: () => {
        if (!url) return;
        if (url.startsWith('/')) {
          navigate(url);
        } else {
          window.open(url, '_blank', 'noopener,noreferrer');
        }
      },
    });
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
        'fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs',
        closing ? 'cs-backdrop-out' : 'cs-backdrop-in'
      )}
    >
      <div
        className={cn(
          'relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xl',
          closing ? 'cs-modal-pop-out' : 'cs-modal-pop-in'
        )}
      >
        {/* Top Game-Notice Header */}
        <div
          style={{
            background:
              'linear-gradient(125deg, color-mix(in srgb, var(--accent-soft) 90%, #FFFFFF) 0%, var(--surface-primary) 75%)',
          }}
          className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] px-5 py-4"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] shadow-2xs">
              <BrandLogo className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--editorial-highlight)]">
                  <Megaphone className="h-3 w-3" />
                  Official Notice
                </span>
                {config.versionTag ? (
                  <span className="rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-primary)]">
                    {config.versionTag}
                  </span>
                ) : null}
                {isPreview ? (
                  <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                    Mode Preview Lokal
                  </span>
                ) : null}
              </div>
              <h2 className="mt-0.5 text-lg font-bold tracking-tight text-[var(--text-primary)]">
                {config.title || "What's New in Cozel"}
              </h2>
              {config.subtitle ? (
                <p className="text-xs text-[var(--text-secondary)]">{config.subtitle}</p>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            aria-label="Tutup pengumuman"
            onClick={() => triggerClose()}
            className="rounded-xl p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Feature Tabs if > 1 item */}
        {config.items.length > 1 ? (
          <div className="cs-scroller flex items-center gap-1.5 overflow-x-auto border-b border-[var(--border-color)] bg-[var(--surface-secondary)]/60 px-5 py-2.5">
            {config.items.map((item, idx) => {
              const active = idx === safeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={cn(
                    'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors cs-focus cursor-pointer',
                    active
                      ? 'border-[var(--accent-color)] bg-[var(--accent-color)] font-semibold text-[var(--accent-foreground)]'
                      : 'border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <span>{idx + 1}.</span>
                  <span className="max-w-[160px] truncate">{item.title || `Item ${idx + 1}`}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Active Announcement Body + Per-Item Image Showcase */}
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

          <div className="space-y-2">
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

            <h3 className="text-base font-bold leading-snug text-[var(--text-primary)]">
              {currentItem.title}
            </h3>

            {currentItem.description ? (
              <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-3.5 text-xs leading-relaxed text-[var(--text-primary)]">
                <FormattedChatText text={currentItem.description} />
              </div>
            ) : null}
          </div>
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] bg-[var(--surface-secondary)]/50 px-5 py-3">
          {config.items.length > 1 ? (
            <div className="flex items-center gap-1.5">
              <Button
                size="xs"
                variant="outline"
                disabled={safeIdx === 0 || closing}
                onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Sebelumnya</span>
              </Button>
              <span className="px-1.5 font-mono text-[11px] font-semibold text-[var(--text-muted)]">
                {safeIdx + 1} / {config.items.length}
              </span>
              <Button
                size="xs"
                variant="outline"
                disabled={safeIdx >= config.items.length - 1 || closing}
                onClick={() => setActiveIdx((i) => Math.min(config.items.length - 1, i + 1))}
              >
                <span>Berikutnya</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : (
            <span className="text-[11px] text-[var(--text-muted)]">
              Cozel - Content System Management
            </span>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="xs"
              variant="ghost"
              disabled={closing}
              onClick={() => triggerClose({ muteForever: true })}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <BellOff className="h-3.5 w-3.5" />
              <span>Jangan munculkan lagi</span>
            </Button>

            {currentItem.ctaLabel && currentItem.ctaUrl ? (
              <Button size="sm" variant="secondary" disabled={closing} onClick={handleCta}>
                <span>{currentItem.ctaLabel}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            ) : null}

            <Button size="sm" variant="primary" disabled={closing} onClick={() => triggerClose()}>
              <span>Mengerti</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
