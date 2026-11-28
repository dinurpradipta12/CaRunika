import carouselLogo from '@/carousel-logo.png';
import carouselWhiteLogo from '@/carouselwhite-logo.png';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { cn } from '@/utils/cn';
import { isDarkColor } from '@/utils/color';

/** Theme-aware Carousel Studio brand logo (uses white mark on dark themes, dark mark on light themes). */
export function BrandLogo({
  className,
  alt = '',
}: {
  className?: string;
  alt?: string;
}) {
  const themeId = useSettingsStore((s) => s.settings.themeId);
  const customBg = useSettingsStore((s) => s.settings.customTheme.appBackground);

  const isDark = themeId === 'dark' || (themeId === 'custom' && isDarkColor(customBg));

  return (
    <img
      src={isDark ? carouselWhiteLogo : carouselLogo}
      alt={alt}
      aria-hidden={alt === '' ? true : undefined}
      className={cn('object-contain select-none', className)}
    />
  );
}
