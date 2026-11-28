import { useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { FONT_COMBINATIONS, type FontCombinationPreset } from '@/constants/fontCombinations';
import { useEditorStore } from '@/stores/useEditorStore';
import { useToastStore } from '@/stores/useToastStore';
import { cn } from '@/utils/cn';

export function FontCombinationsPanel() {
  const project = useEditorStore((s) => s.project);
  const addElement = useEditorStore((s) => s.addElement);
  const applyFontPairingToDeck = useEditorStore((s) => s.applyFontPairingToDeck);
  const pushToast = useToastStore((s) => s.pushToast);

  const [filter, setFilter] = useState<'all' | 'adobe-10' | 'canva'>('all');

  if (!project) return null;

  const list =
    filter === 'all'
      ? FONT_COMBINATIONS
      : FONT_COMBINATIONS.filter((item) => item.category === filter);

  const handleInsertPreset = (preset: FontCombinationPreset) => {
    const scale = project.width / 1080;
    const cx = project.width / 2;
    const cy = project.height / 2;

    preset.items.forEach((item) => {
      const w = Math.round(item.width * scale);
      const h = Math.round(item.height * scale);
      addElement({
        type: 'text',
        name: `${preset.name} — ${item.fontFamily}`,
        text: item.uppercase ? item.content.toUpperCase() : item.content,
        x: Math.round(cx - w / 2),
        y: Math.round(cy + item.offsetY * scale - h / 2),
        width: w,
        height: h,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        fontFamily: item.fontFamily,
        fontSize: Math.round(item.fontSize * scale),
        fontWeight: item.fontWeight,
        italic: item.italic,
        underline: false,
        textAlign: 'center',
        lineHeight: item.lineHeight,
        letterSpacing: item.letterSpacing,
        color: item.color || '#111111',
        textTransform: item.uppercase ? 'uppercase' : 'none',
      });
    });

    pushToast({ title: `Kombinasi "${preset.name}" disisipkan`, variant: 'success' });
  };

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
          Font Combinations
        </h2>
        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
          Pasangan tipografi kurasi Adobe &amp; Canva. Sisipkan ke slide atau terapkan ke seluruh deck.
        </p>
      </div>

      <div className="flex gap-1">
        {(
          [
            ['all', 'Semua'],
            ['adobe-10', 'Adobe'],
            ['canva', 'Canva'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={cn(
              'flex-1 rounded-lg border py-1 text-[11px] font-medium cursor-pointer transition-colors',
              filter === id
                ? 'border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-2.5">
        {list.map((preset) => (
          <div
            key={preset.id}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
                {preset.name}
              </span>
              <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[9px] font-semibold text-[var(--accent-color)]">
                {preset.badge}
              </span>
            </div>

            <div className="rounded-lg border border-black/10 bg-white px-2.5 py-3 text-center text-zinc-900">
              <p
                className="truncate text-lg leading-tight"
                style={{
                  fontFamily: `'${preset.items[0].fontFamily}', serif`,
                  fontWeight: preset.items[0].fontWeight,
                  fontStyle: preset.items[0].italic ? 'italic' : 'normal',
                }}
              >
                {preset.items[0].content}
              </p>
              <p
                className="mt-0.5 truncate text-xs"
                style={{
                  fontFamily: `'${preset.items[1].fontFamily}', sans-serif`,
                  fontWeight: preset.items[1].fontWeight,
                  fontStyle: preset.items[1].italic ? 'italic' : 'normal',
                }}
              >
                {preset.items[1].content}
              </p>
            </div>

            <p className="text-[10px] text-[var(--text-muted)] truncate">
              {preset.pairingLabel}
            </p>

            <div className="grid grid-cols-2 gap-1.5">
              <Button size="xs" variant="primary" onClick={() => handleInsertPreset(preset)}>
                <Plus className="h-3 w-3" />
                <span>Sisipkan</span>
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  applyFontPairingToDeck(preset.headingFont, preset.bodyFont);
                  pushToast({
                    title: `Font deck diubah ke ${preset.pairingLabel}`,
                    variant: 'success',
                  });
                }}
              >
                <Sparkles className="h-3 w-3" />
                <span>Ke Deck</span>
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
