import Image from 'next/image';
import type { Locale } from '@chatofy/i18n';
import { cn } from '@/lib/utils';

/**
 * Real screenshots, captured from the built extension loaded into Chromium with the
 * browser's interface language set to each locale, so Chrome's own buttons read as the
 * steps name them. Not mockups: the page tells someone where to click in a UI we do not
 * draw, and a drawing of Chrome would be wrong the day Chrome moves a button.
 * Dimensions are the files' own (captured at 2x).
 */
const SHOTS = {
  // Beside the install steps from `lg`, the full column below it.
  extensions: {
    file: 'chrome-extensions',
    width: 1680,
    height: 800,
    sizes: '(min-width: 1024px) 50vw, 100vw',
  },
  // The popup over a Meet tab, in the hero. Never wider than the real popup.
  popup: { file: 'popup-sign-in', width: 680, height: 720, sizes: '20rem' },
} as const;

export type ExtensionShot = keyof typeof SHOTS;

/** A screenshot on the page ground: a hairline frame, no shadow, never a control. */
export function ExtensionScreenshot({
  shot,
  locale,
  alt,
  className,
}: {
  shot: ExtensionShot;
  locale: Locale;
  alt: string;
  className?: string;
}) {
  const { file, width, height, sizes } = SHOTS[shot];
  return (
    <Image
      src={`/extension-guide/${file}-${locale}.png`}
      alt={alt}
      width={width}
      height={height}
      sizes={sizes}
      className={cn('border-hairline h-auto w-full rounded-xl border', className)}
    />
  );
}
