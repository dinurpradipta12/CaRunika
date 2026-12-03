import { Check } from 'lucide-react';
import type { CarouselTemplate } from '@/types/domain';
import type { CarouselThemeStyle } from '@/types/project';
import { cn } from '@/utils/cn';

function getSwatchVisualStyle(themeStyle: CarouselThemeStyle, template: CarouselTemplate) {
  if (!template.isBuiltIn || template.customPaletteOverride) {
    const hasGradient =
      template.gradientStops && template.gradientStops.length >= 2;
    const background = hasGradient
      ? `linear-gradient(135deg, ${template.gradientStops!
          .map((s) => `${s.color} ${Math.round(s.offset * 100)}%`)
          .join(', ')})`
      : `linear-gradient(135deg, ${template.palette.background} 58%, ${template.palette.accent} 58%)`;
    return {
      background,
      textColor: template.palette.textPrimary,
      badgeBg: template.palette.accent,
      badgeFg: template.palette.ctaText,
    };
  }

  switch (themeStyle) {
    case 'minimalis-manrope':
      return {
        background: 'linear-gradient(135deg, #F7F7F5 58%, #2B4EFF 58%)',
        textColor: '#202020',
        badgeBg: '#2B4EFF',
        badgeFg: '#FFFFFF',
      };
    case 'soft-card-editorial':
      return {
        background: 'linear-gradient(135deg, #F5F3FA 58%, #5B3FD3 58%)',
        textColor: '#181626',
        badgeBg: '#5B3FD3',
        badgeFg: '#FFFFFF',
      };
    case 'monochrome-ink':
      return {
        background: 'linear-gradient(135deg, #F8F8F8 55%, #141414 55%)',
        textColor: '#141414',
        badgeBg: '#141414',
        badgeFg: '#FFFFFF',
      };
    case 'obsidian-swiss':
      return {
        background: 'linear-gradient(135deg, #0A0A0A 62%, #7C5CFF 62%)',
        textColor: '#FFFFFF',
        badgeBg: '#7C5CFF',
        badgeFg: '#FFFFFF',
      };
    case 'aura-gradient':
      return {
        background: 'linear-gradient(130deg, #F4DCE6 0%, #F7BFA0 52%, #F7CE46 100%)',
        textColor: '#1A1715',
        badgeBg: 'transparent',
        badgeFg: '#1A1715',
      };
    case 'editorial-ivory':
      return {
        background: 'linear-gradient(135deg, #F6F2EA 58%, #E24A33 58%)',
        textColor: '#1A1918',
        badgeBg: '#E24A33',
        badgeFg: '#FFFFFF',
      };
    case 'cobalt-blueprint':
      return {
        background: 'linear-gradient(135deg, #0E2460 60%, #38BDF8 60%)',
        textColor: '#F8FAFC',
        badgeBg: '#38BDF8',
        badgeFg: '#0E2460',
      };
    case 'terracotta-warm':
      return {
        background: 'linear-gradient(135deg, #F4ECE4 58%, #B84A27 58%)',
        textColor: '#261C17',
        badgeBg: '#B84A27',
        badgeFg: '#FCF8F4',
      };
    case 'sage-minimal':
      return {
        background: 'linear-gradient(135deg, #EEF2EE 58%, #2D6A4F 58%)',
        textColor: '#1E352F',
        badgeBg: '#2D6A4F',
        badgeFg: '#FFFFFF',
      };
    case 'midnight-neon':
      return {
        background: 'linear-gradient(135deg, #0B0F19 60%, #C8FF3D 60%)',
        textColor: '#F8FAFC',
        badgeBg: '#C8FF3D',
        badgeFg: '#0B0F19',
      };
    case 'crimson-press':
      return {
        background: 'linear-gradient(135deg, #FAF9F7 58%, #9B1B30 58%)',
        textColor: '#161618',
        badgeBg: '#9B1B30',
        badgeFg: '#FFFFFF',
      };
    case 'espresso-highlight':
    default:
      return {
        background: `linear-gradient(135deg, ${template.palette.background} 60%, ${template.palette.accent} 60%)`,
        textColor: '#FFFFFF',
        badgeBg: '#9E6D41',
        badgeFg: '#FFFFFF',
      };
  }
}

export function ThemeBadgeSwatch({
  template,
  className,
}: {
  template: CarouselTemplate;
  className?: string;
}) {
  const style = getSwatchVisualStyle(template.themeStyle, template);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block h-4 w-4 shrink-0 rounded-full border border-black/20 shadow-2xs',
        className
      )}
      style={{ background: style.background }}
    />
  );
}

export function ThemeVisualCard({
  template,
  selected,
  onSelect,
}: {
  template: CarouselTemplate;
  selected: boolean;
  onSelect: () => void;
}) {
  const renderMiniArt = () => {
    switch (template.themeStyle) {
      case 'minimalis-manrope':
        return (
          <div className="relative flex h-12 w-full flex-col justify-between overflow-hidden rounded-lg border border-black/10 bg-[#F7F7F5] p-2">
            <div className="flex items-center justify-between text-[6px] text-[#85857F]">
              <span>@handle</span>
              <span>1/10</span>
            </div>
            <p className="text-[9px] font-extrabold leading-tight tracking-tight text-[#202020]">
              Minimalis Manrope
            </p>
            <div className="absolute bottom-0 left-0 h-1 w-2/3 bg-[#2B4EFF]" />
          </div>
        );
      case 'soft-card-editorial':
        return (
          <div className="relative flex h-12 w-full flex-col justify-between overflow-hidden rounded-lg border border-[#E3DDF5] bg-[#F5F3FA] p-2">
            <div className="flex items-center justify-between text-[6px] font-semibold text-[#5B3FD3]">
              <span>#Catatan</span>
              <span className="text-[#524E66]">01/09</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="h-3.5 flex-1 rounded-md border border-[#E3DDF5] bg-white" />
              <span className="h-3.5 w-8 rounded-md bg-[#5B3FD3]" />
            </div>
          </div>
        );
      case 'monochrome-ink':
        return (
          <div className="relative h-12 w-full overflow-hidden rounded-lg border border-black/10 bg-[#F8F8F8] p-2">
            <div
              className="pointer-events-none absolute -right-2 -top-2 h-10 w-10 rounded-full bg-radial from-black/35 via-black/15 to-transparent"
              aria-hidden="true"
            />
            <p className="text-[9px] font-extrabold leading-tight tracking-tight text-[#141414]">
              BOLD INK
            </p>
            <span className="mt-1 inline-block rounded-[2px] bg-[#141414] px-1 py-0.5 text-[6px] font-bold tracking-wider text-white">
              CONTRAST
            </span>
          </div>
        );

      case 'obsidian-swiss':
        return (
          <div className="relative flex h-12 w-full flex-col justify-between overflow-hidden rounded-lg border border-white/10 bg-[#0A0A0A] p-2">
            <div className="flex items-center justify-between">
              <span className="text-[8px] font-extrabold tracking-tight text-white">01 SWISS</span>
              <span className="h-1.5 w-4 rounded-xs bg-[#7C5CFF]" />
            </div>
            <div className="flex gap-1">
              <span className="h-1.5 w-6 rounded-xs bg-[#7C5CFF]" />
              <span className="h-1.5 w-4 rounded-xs bg-white/85" />
            </div>
          </div>
        );

      case 'aura-gradient':
        return (
          <div
            className="relative flex h-12 w-full flex-col justify-between overflow-hidden rounded-lg border border-black/10 p-2"
            style={{
              background: 'linear-gradient(128deg, #F4DCE6 0%, #F7BFA0 54%, #F7CE46 100%)',
            }}
          >
            <p className="font-serif text-[10px] font-bold leading-tight text-[#1A1715]">
              Editorial Serif
            </p>
            <div className="flex items-center justify-between">
              <span className="text-[7px] text-[#1A1715]/75">@studio</span>
              <span className="rounded-full border border-[#1A1715] px-1.5 py-0.5 text-[6px] font-medium text-[#1A1715]">
                swipe
              </span>
            </div>
          </div>
        );

      case 'espresso-highlight':
        return (
          <div className="relative flex h-12 w-full flex-col items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-[#1E1B18] p-2 text-center">
            <p className="text-[8px] font-bold text-white">Scale Your Idea</p>
            <span className="mt-0.5 inline-block rounded-sm bg-[#9E6D41] px-1.5 py-0.5 text-[7px] font-bold text-white">
              Proven Highlight
            </span>
          </div>
        );

      case 'editorial-ivory':
        return (
          <div className="relative flex h-12 w-full flex-col items-center justify-center overflow-hidden rounded-lg border border-black/10 bg-[#F6F2EA] p-2 text-center">
            <span className="rounded-full bg-[#1F4E43] px-1.5 py-0.5 text-[6px] font-semibold text-[#F6F2EA]">
              EDITORIAL
            </span>
            <p className="mt-0.5 font-serif text-[9px] font-bold text-[#1A2421]">Quiet Ivory</p>
          </div>
        );

      case 'cobalt-blueprint':
        return (
          <div className="relative flex h-12 w-full flex-col justify-between overflow-hidden rounded-lg border border-white/15 bg-[#0E2460] p-2">
            <span className="font-mono text-[7px] font-bold text-[#38BDF8]">SYS // 01</span>
            <p className="font-mono text-[8px] font-bold text-white">BLUEPRINT</p>
          </div>
        );

      case 'terracotta-warm':
        return (
          <div className="relative flex h-12 w-full flex-col items-center justify-center overflow-hidden rounded-lg border border-black/10 bg-[#F4ECE4] p-2 text-center">
            <p className="font-serif text-[9px] font-bold text-[#261C17]">Warm Story</p>
            <span className="mt-0.5 h-1 w-8 rounded-full bg-[#B84A27]" />
          </div>
        );

      case 'sage-minimal':
        return (
          <div className="relative flex h-12 w-full flex-col items-center justify-center overflow-hidden rounded-lg border border-black/10 bg-[#EEF2EE] p-2 text-center">
            <div className="rounded-md bg-white px-2 py-1 shadow-2xs">
              <p className="text-[8px] font-bold text-[#1E352F]">Calm Sage</p>
            </div>
          </div>
        );

      case 'midnight-neon':
        return (
          <div className="relative flex h-12 w-full flex-col justify-between overflow-hidden rounded-lg border border-white/15 bg-[#0B0F19] p-2">
            <span className="inline-block w-fit rounded-sm bg-[#C8FF3D] px-1 py-0.5 text-[6px] font-extrabold text-[#0B0F19]">
              HOOK
            </span>
            <p className="text-[9px] font-extrabold tracking-wide text-white">MIDNIGHT NEON</p>
          </div>
        );

      case 'crimson-press':
      default:
        return (
          <div className="relative flex h-12 w-full flex-col justify-between overflow-hidden rounded-lg border border-black/10 bg-[#FAF9F7] p-2">
            <span className="h-0.5 w-6 bg-[#9B1B30]" />
            <p className="font-serif text-[9px] font-bold text-[#161618]">Crimson Press</p>
          </div>
        );
    }
  };

  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'group relative flex flex-col gap-1.5 rounded-xl border p-2 text-left transition-all cs-focus cursor-pointer',
        selected
          ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent-color)]/35'
          : 'border-[var(--border-color)] bg-[var(--surface-secondary)] hover:border-[var(--text-muted)] hover:bg-[var(--surface-elevated)]'
      )}
    >
      {renderMiniArt()}
      <div className="flex items-center justify-between gap-1 px-0.5">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
            {template.name}
          </p>
          <p className="truncate text-[10px] text-[var(--text-muted)]">
            {template.fonts.heading}
          </p>
        </div>
        {selected ? (
          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--accent-color)] text-[var(--accent-foreground)]">
            <Check className="h-2.5 w-2.5" />
          </span>
        ) : null}
      </div>
    </button>
  );
}

/** Compact single-row radio pill used on the AI Assistant workspace to maximize Live Preview height. */
export function ThemeCompactPill({
  template,
  selected,
  onSelect,
}: {
  template: CarouselTemplate;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 text-left transition-all cs-focus cursor-pointer min-w-0',
        selected
          ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent-color)]/35 font-semibold text-[var(--text-primary)]'
          : 'border-[var(--border-color)] bg-[var(--surface-secondary)] font-medium text-[var(--text-secondary)] hover:border-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <ThemeBadgeSwatch template={template} className="h-3.5 w-3.5" />
        <span className="truncate text-[11px]">{template.name}</span>
      </span>
      {selected ? <Check className="h-3 w-3 shrink-0 text-[var(--accent-color)]" /> : null}
    </button>
  );
}

/** Sleek horizontal mini-card for the Create Hub Theme Gallery strip. */
export function ThemeGalleryCard({
  template,
  selected,
  onSelect,
}: {
  template: CarouselTemplate;
  selected: boolean;
  onSelect: () => void;
}) {
  const { background, textPrimary, accent } = template.palette;
  const isAura = template.themeStyle === 'aura-gradient';
  const swatchBg = isAura
    ? 'linear-gradient(130deg, #F4DCE6 0%, #F7BFA0 55%, #F7CE46 100%)'
    : background;

  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      title={`${template.name} • ${template.fonts.heading}`}
      className={cn(
        'group flex w-[112px] shrink-0 snap-start flex-col gap-1 rounded-xl border p-1.5 text-left transition-all cs-focus cursor-pointer',
        selected
          ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent-color)]/35'
          : 'border-[var(--border-color)] bg-[var(--surface-secondary)] hover:border-[var(--text-muted)] hover:bg-[var(--surface-primary)]'
      )}
    >
      <div
        style={{ background: swatchBg }}
        className="relative flex h-9 w-full flex-col justify-between overflow-hidden rounded-lg border border-black/10 p-1.5"
      >
        <div className="flex items-center justify-between gap-1">
          <span
            style={{ backgroundColor: accent }}
            className="h-1.5 w-4 rounded-full"
          />
          {selected ? (
            <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[var(--accent-color)] text-[var(--accent-foreground)] shadow-2xs">
              <Check className="h-2.5 w-2.5" />
            </span>
          ) : null}
        </div>
        <div className="space-y-0.5">
          <div
            style={{ backgroundColor: textPrimary, opacity: 0.9 }}
            className="h-1.5 w-14 rounded-full"
          />
          <div
            style={{ backgroundColor: textPrimary, opacity: 0.4 }}
            className="h-1 w-9 rounded-full"
          />
        </div>
      </div>

      <p
        className={cn(
          'truncate px-0.5 text-[10px] leading-tight',
          selected
            ? 'font-semibold text-[var(--text-primary)]'
            : 'font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]'
        )}
      >
        {template.name}
      </p>
    </button>
  );
}
