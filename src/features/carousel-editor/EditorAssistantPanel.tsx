import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { FormattedChatText } from '@/components/chat/ChatMessageContent';
import { Button } from '@/components/common/Button';
import { ProFeatureLockCard } from '@/components/monetization/ProFeatureLockCard';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import {
  areActionsMutuallyExclusiveChoices,
  executeEditorAssistantActionWithStatus,
  runEditorAssistantTurn,
  type EditorAssistantAction,
  type EditorAssistantMessage,
} from '@/services/ai/editorAssistantService';
import { resolveActiveAIProvider } from '@/services/ai/aiService';
import { useEditorStore } from '@/stores/useEditorStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { RewriteStyle } from '@/types/ai';
import type { TextSlideElement } from '@/types/project';
import { cn } from '@/utils/cn';
import { createId } from '@/utils/id';

const QUICK_REWRITE_MODES: ReadonlyArray<[RewriteStyle, string]> = [
  ['shorten', 'Shorten'],
  ['expand', 'Expand'],
  ['simplify', 'Simplify'],
  ['professional', 'Professional'],
  ['conversational', 'Conversational'],
  ['persuasive', 'Persuasive'],
];

const EDITOR_QUICK_PROMPTS = [
  'Persingkat teks slide ini biar lebih padat',
  'Buatkan 3 opsi hook headline lebih tajam',
  'Rapikan & selaraskan semua slide di deck',
  'Perbaiki teks yang kepanjangan / overflow',
];

export function EditorAssistantPanel() {
  const project = useEditorStore((s) => s.project);
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex);
  const selectedElementIds = useEditorStore((s) => s.selectedElementIds);
  const updateElement = useEditorStore((s) => s.updateElement);
  const updateSlideProperties = useEditorStore((s) => s.updateSlideProperties);

  const settings = useSettingsStore((s) => s.settings);
  const pushToast = useToastStore((s) => s.pushToast);

  const [rewriteStyle, setRewriteStyle] = useState<RewriteStyle>('shorten');
  const [revisedText, setRevisedText] = useState<string>('');
  const [rewriteBusy, setRewriteBusy] = useState(false);

  const [messages, setMessages] = useState<EditorAssistantMessage[]>([]);
  const [input, setInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const projectId = project?.id || 'default';
  const storageKey = `cozel_editor_chat_${projectId}`;

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as EditorAssistantMessage[];
        if (Array.isArray(parsed)) {
          setMessages(parsed);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    setMessages([]);
  }, [storageKey]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-24)));
    } catch {
      // ignore storage quota errors
    }
    if (scrollerRef.current) {
      scrollerRef.current.scrollTop = scrollerRef.current.scrollHeight;
    }
  }, [messages, storageKey]);

  const isFreeRestricted = useMonetizationStore((s) => s.isFreeRestricted());
  if (!project) return null;
  if (isFreeRestricted) {
    return (
      <div className="p-3">
        <ProFeatureLockCard feature="editor_assistant" compact />
      </div>
    );
  }
  const slide = project.slides[activeSlideIndex] || project.slides[0];
  if (!slide) return null;

  const selectedTextEl = slide.elements.find(
    (el): el is TextSlideElement =>
      selectedElementIds.includes(el.id) &&
      (el.type === 'text' || el.type === 'heading' || el.type === 'paragraph')
  );

  const handleRunRewriteOrShorten = async (mode: RewriteStyle) => {
    const source = selectedTextEl?.text || slide.body || slide.headline;
    if (!source.trim()) return;
    setRewriteBusy(true);
    try {
      const { provider, model } = resolveActiveAIProvider(settings);
      const output = await provider.rewriteContent(source, mode, settings.ai.defaultTone, model);
      setRevisedText(output);
    } catch (err) {
      pushToast({
        title: 'AI rewrite fallback used',
        description: err instanceof Error ? err.message : 'Check AI settings',
        variant: 'warning',
      });
    } finally {
      setRewriteBusy(false);
    }
  };

  const handleSendPrompt = async (overrideText?: string) => {
    const promptText = (overrideText ?? input).trim();
    if (!promptText || chatBusy) return;
    if (!overrideText) setInput('');

    const userMsg: EditorAssistantMessage = {
      id: createId('msg'),
      role: 'user',
      text: promptText,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setChatBusy(true);

    try {
      const result = await runEditorAssistantTurn({
        instruction: promptText,
        history: nextHistory,
        project,
        activeSlideIndex,
        selectedElementIds,
        settings,
        brand: project.brandSnapshot,
      });

      const shouldAutoApply =
        result.actions.length > 0 && !areActionsMutuallyExclusiveChoices(result.actions);
      const autoAppliedKeys: string[] = [];
      let lastSuccessMessage = '';
      let firstFailureMessage = '';

      if (shouldAutoApply) {
        result.actions.forEach((act, idx) => {
          const res = executeEditorAssistantActionWithStatus(act);
          if (res.ok) {
            autoAppliedKeys.push(`${idx}`);
            lastSuccessMessage = res.message;
          } else if (!firstFailureMessage) {
            firstFailureMessage = res.message;
          }
        });
      }

      const assistantMsg: EditorAssistantMessage = {
        id: createId('msg'),
        role: 'assistant',
        text: result.reply,
        actions: result.actions,
        appliedActionKeys: autoAppliedKeys,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (autoAppliedKeys.length > 0) {
        pushToast({
          title:
            autoAppliedKeys.length > 1
              ? `${autoAppliedKeys.length} perubahan otomatis diterapkan`
              : lastSuccessMessage || 'Perubahan otomatis diterapkan',
          variant: 'success',
        });
      } else if (firstFailureMessage) {
        pushToast({
          title: firstFailureMessage,
          variant: 'warning',
        });
      }
    } catch (err) {
      pushToast({
        title: 'Cozel Assistant gagal merespons',
        description: err instanceof Error ? err.message : 'Coba lagi sebentar.',
        variant: 'error',
      });
    } finally {
      setChatBusy(false);
    }
  };

  const handleApplyAction = (msgId: string, actionIdx: number, action: EditorAssistantAction) => {
    const res = executeEditorAssistantActionWithStatus(action);
    if (!res.ok) {
      pushToast({ title: res.message, variant: 'warning' });
      return;
    }
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
              ...m,
              appliedActionKeys: Array.from(
                new Set([...(m.appliedActionKeys || []), `${actionIdx}`])
              ),
            }
          : m
      )
    );
    pushToast({ title: res.message, variant: 'success' });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5">
      {/* Header + Context Badge */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="flex h-5 w-5 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-color)]">
              <Sparkles className="h-3 w-3" />
            </span>
            <h2 className="text-xs font-semibold tracking-tight text-[var(--text-primary)]">
              Cozel Editor Assistant
            </h2>
          </div>
          <p className="mt-0.5 truncate text-[10.5px] text-[var(--text-muted)]">
            Slide {activeSlideIndex + 1}/{project.slides.length} •{' '}
            {selectedTextEl ? `Elemen: "${selectedTextEl.name}"` : 'Seluruh Slide & Deck'}
          </p>
        </div>

        {messages.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              try {
                window.sessionStorage.removeItem(storageKey);
              } catch {
                // ignore
              }
            }}
            title="Reset percakapan editor"
            className="inline-flex h-6 items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <RotateCcw className="h-2.5 w-2.5" />
            <span>Reset</span>
          </button>
        ) : null}
      </div>

      {/* 1-Click Quick Rewrite Strip */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-2 space-y-1.5">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Quick Rewrite {selectedTextEl ? `• ${selectedTextEl.name}` : `• Slide ${activeSlideIndex + 1}`}
        </p>
        <div className="grid grid-cols-3 gap-1">
          {QUICK_REWRITE_MODES.map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              disabled={rewriteBusy}
              onClick={() => {
                setRewriteStyle(mode);
                void handleRunRewriteOrShorten(mode);
              }}
              className={cn(
                'rounded-lg border px-1.5 py-1 text-[10.5px] font-medium transition-colors cursor-pointer disabled:opacity-50',
                rewriteStyle === mode && revisedText
                  ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] text-[var(--accent-color)]'
                  : 'border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {revisedText ? (
          <div className="space-y-1.5 border-t border-[var(--border-color)] pt-2 text-[11px]">
            <textarea
              rows={3}
              value={revisedText}
              onChange={(e) => setRevisedText(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] p-1.5 text-[11px] text-[var(--text-primary)]"
            />
            <div className="flex gap-1.5">
              <Button
                size="xs"
                className="flex-1"
                onClick={() => {
                  if (selectedTextEl) {
                    updateElement(selectedTextEl.id, { text: revisedText });
                  } else {
                    const bodyEl = slide.elements.find((e) => e.role === 'body');
                    if (bodyEl) updateElement(bodyEl.id, { text: revisedText });
                    else updateSlideProperties(activeSlideIndex, { body: revisedText });
                  }
                  pushToast({ title: 'Teks diterapkan ke canvas', variant: 'success' });
                }}
              >
                Terapkan
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard?.writeText(revisedText);
                  pushToast({ title: 'Disalin', variant: 'info' });
                }}
              >
                <Copy className="h-3 w-3" />
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Cozel Assistant Conversation Area */}
      <div
        ref={scrollerRef}
        className="cs-scroller flex-1 min-h-[180px] space-y-2.5 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/35 p-2.5"
      >
        {messages.length === 0 ? (
          <div className="space-y-2 py-1">
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              <p className="font-semibold text-[var(--text-primary)]">
                Halo! Saya siap bantu edit deck ini.
              </p>
              <p className="mt-0.5">
                Minta saya persingkat copy, ubah ukuran/warna teks, ganti layout slide, atau selaraskan semua slide sekaligus.
              </p>
            </div>
            <div className="space-y-1">
              {EDITOR_QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void handleSendPrompt(q)}
                  className="flex w-full items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-left text-[10.5px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  <Wand2 className="h-3 w-3 shrink-0 text-[var(--accent-color)]" />
                  <span className="truncate">{q}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={cn(
                'flex flex-col gap-1.5',
                msg.role === 'user' ? 'items-end' : 'items-start'
              )}
            >
              <div
                className={cn(
                  'max-w-[95%] rounded-xl px-2.5 py-2 text-[11px] leading-relaxed',
                  msg.role === 'user'
                    ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                    : 'border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)]'
                )}
              >
                {msg.role === 'user' ? (
                  <span>{msg.text}</span>
                ) : (
                  <FormattedChatText text={msg.text} />
                )}
              </div>

              {msg.actions && msg.actions.length > 0 ? (
                <div className="flex w-full flex-col gap-1">
                  {msg.actions.map((action, idx) => {
                    const applied = msg.appliedActionKeys?.includes(`${idx}`);
                    return (
                      <button
                        key={`${msg.id}-${idx}`}
                        type="button"
                        onClick={() => handleApplyAction(msg.id, idx, action)}
                        className={cn(
                          'flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[10.5px] font-semibold transition-colors cursor-pointer',
                          applied
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700'
                            : 'border-[var(--accent-color)]/45 bg-[var(--accent-soft)]/70 text-[var(--accent-color)] hover:bg-[var(--accent-soft)]'
                        )}
                      >
                        <span className="truncate">{action.label}</span>
                        {applied ? (
                          <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px]">
                            <Check className="h-3 w-3" /> Diterapkan
                          </span>
                        ) : (
                          <span className="shrink-0 rounded bg-[var(--accent-color)] px-1.5 py-0.5 text-[9.5px] text-[var(--accent-foreground)]">
                            Terapkan
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ))
        )}

        {chatBusy ? (
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
            <Loader2 className="h-3 w-3 animate-spin text-[var(--accent-color)]" />
            <span>Cozel Assistant sedang menyusun revisi...</span>
          </div>
        ) : null}
      </div>

      {/* Chat Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSendPrompt();
        }}
        className="flex items-end gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] p-1.5"
      >
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSendPrompt();
            }
          }}
          placeholder="Minta edit slide ini atau seluruh deck..."
          className="min-w-0 flex-1 resize-none bg-transparent px-1 py-0.5 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />
        <Button
          type="submit"
          size="xs"
          disabled={chatBusy || !input.trim()}
          aria-label="Kirim ke Cozel Editor Assistant"
          className="shrink-0"
        >
          <Send className="h-3 w-3" />
        </Button>
      </form>
    </div>
  );
}
