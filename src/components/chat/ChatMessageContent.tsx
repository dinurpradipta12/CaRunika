import { useEffect, useState, type ReactNode } from 'react';
import { Check, Loader2, Send, Sparkles } from 'lucide-react';
import { Button } from '@/components/common/Button';
import type { ClarifyQuestionItem } from '@/services/ai/agentSkills';
import { cn } from '@/utils/cn';

/**
 * Safely render lightweight inline markdown (**bold**, *italic*, `code`) inside chat bubbles
 * without dangerouslySetInnerHTML so asterisks never leak as raw syntax.
 */
function renderInlineNodes(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--text-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-[var(--text-primary)]">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-[var(--app-background)] px-1 py-0.5 font-mono text-[11px] text-[var(--text-primary)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

export function FormattedChatText({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);

  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-[var(--text-primary)]">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1" />;
        }

        const numbered = trimmed.match(/^(\d+[.)])\s+(.+)$/);
        if (numbered) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="mt-0.5 min-w-[1.25rem] font-semibold text-[var(--text-muted)]">
                {numbered[1]}
              </span>
              <span className="min-w-0 flex-1">{renderInlineNodes(numbered[2])}</span>
            </div>
          );
        }

        const bullet = trimmed.match(/^(?:[-•*])\s+(.+)$/);
        if (bullet) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--text-muted)]" />
              <span className="min-w-0 flex-1">{renderInlineNodes(bullet[1])}</span>
            </div>
          );
        }

        return <p key={idx}>{renderInlineNodes(trimmed)}</p>;
      })}
    </div>
  );
}

/**
 * Interactive ChatGPT-style clarifying brief card rendered below AI questions:
 * lets users click strategist-recommended chips, type custom answers per field,
 * or fill all recommendations and send in one click.
 */
export function ClarifyQuestionForm({
  questions,
  submitted,
  disabled,
  onSubmit,
}: {
  questions: ClarifyQuestionItem[];
  submitted?: boolean;
  disabled?: boolean;
  onSubmit: (composedAnswer: string) => void;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    questions.forEach((q) => {
      initial[q.id] = q.recommendedOption || '';
    });
    return initial;
  });

  const [visibleCount, setVisibleCount] = useState<number>(() =>
    submitted || questions.length <= 1 ? questions.length : 1
  );

  useEffect(() => {
    if (submitted) {
      setVisibleCount(questions.length);
      return;
    }
    if (visibleCount >= questions.length) return;
    const id = window.setTimeout(() => {
      setVisibleCount((prev) => Math.min(questions.length, prev + 1));
    }, 240);
    return () => window.clearTimeout(id);
  }, [submitted, visibleCount, questions.length]);

  const allRevealed = submitted || visibleCount >= questions.length;
  const visibleQuestions = questions.slice(0, visibleCount);

  const handleSelectOption = (qid: string, opt: string) => {
    setAnswers((prev) => ({ ...prev, [qid]: opt }));
  };

  const handleFillRecommended = () => {
    const next: Record<string, string> = {};
    questions.forEach((q) => {
      next[q.id] = q.recommendedOption || q.options[0] || '';
    });
    setAnswers(next);
  };

  const handleSubmit = () => {
    const summaryLines = questions.map((q) => {
      const val = (answers[q.id] || q.recommendedOption || q.options[0] || 'Sesuai rekomendasi').trim();
      return `• ${q.label}: ${val}`;
    });
    onSubmit(summaryLines.join('\n'));
  };

  if (submitted) {
    return (
      <div className="flex items-center gap-1.5 rounded-xl border border-[var(--success-color)]/45 bg-[var(--success-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--success-color)]">
        <Check className="h-3.5 w-3.5 shrink-0" />
        <span>Jawaban brief sudah dikirim ke Cozel Assistant</span>
      </div>
    );
  }

  return (
    <div
      aria-label="Formulir Klarifikasi Brief"
      className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3 text-xs shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)]/70 pb-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
          <span className="text-[11px] font-semibold text-[var(--text-primary)]">
            Isi Cepat Arah Konten (atau klik rekomendasi)
          </span>
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={handleFillRecommended}
          className="text-[11px] font-medium text-[var(--editorial-highlight)] hover:underline disabled:opacity-50 cs-focus cursor-pointer"
        >
          Pakai Semua Rekomendasi
        </button>
      </div>

      <div className="space-y-3">
        {visibleQuestions.map((q, idx) => {
          const currentVal = answers[q.id] ?? '';
          return (
            <div key={q.id} className="cs-panel-stack-in space-y-1.5">
              <div className="flex items-baseline gap-1.5">
                <span className="text-[10px] font-bold text-[var(--text-muted)]">{idx + 1}.</span>
                <label
                  htmlFor={`clarify-input-${q.id}`}
                  className="text-[11px] font-semibold text-[var(--text-primary)]"
                >
                  {q.label}
                </label>
              </div>
              {q.question && q.question !== q.label ? (
                <p className="text-[11px] leading-snug text-[var(--text-secondary)]">{q.question}</p>
              ) : null}

              {q.options.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {q.options.map((opt) => {
                    const isSelected = currentVal.trim() === opt.trim();
                    const isRecommended = q.recommendedOption && opt === q.recommendedOption;
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleSelectOption(q.id, opt)}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors cs-focus cursor-pointer disabled:opacity-50',
                          isSelected
                            ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                            : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:border-[var(--text-muted)]'
                        )}
                      >
                        <span>{opt}</span>
                        {isRecommended ? (
                          <span className="rounded bg-[var(--editorial-highlight)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[var(--accent-foreground)]">
                            Rek
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              <input
                id={`clarify-input-${q.id}`}
                type="text"
                disabled={disabled}
                value={currentVal}
                onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                placeholder={q.placeholder || 'Atau tulis jawabanmu sendiri...'}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)] disabled:opacity-60"
              />
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-[var(--border-color)]/70 pt-2">
        {!allRevealed ? (
          <span className="inline-flex items-center gap-1.5 py-1 text-[11px] text-[var(--text-muted)]">
            <Loader2 className="h-3 w-3 animate-spin" />
            <span>Menyiapkan pertanyaan berikutnya...</span>
          </span>
        ) : (
          <Button
            size="xs"
            variant="primary"
            disabled={disabled}
            onClick={handleSubmit}
          >
            <Send className="h-3 w-3" />
            <span>Kirim Jawaban &amp; Lanjutkan</span>
          </Button>
        )}
      </div>
    </div>
  );
}
