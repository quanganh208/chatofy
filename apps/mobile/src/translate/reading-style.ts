/**
 * A reading appearance and text size turned into what a transcript line is drawn
 * with: sizes on the app's type scale times the reader's step, the leading, the
 * translation's weight, the alignment, and the colours that differ from the token
 * classes. A null colour means "keep the class": the default ink on a ground that
 * does not force its own scheme.
 *
 * Pure, so the arithmetic is tested; the font family is the component's, because it
 * depends on the platform.
 */

import type { ColorScheme } from '@chatofy/ui';
import { withOpacity } from './color-contrast.ts';
import { textSizeScale } from './display-settings.ts';
import {
  LEADING_FACTOR,
  WEIGHT_VALUE,
  drawnScheme,
  groundColor,
  inkColor,
  type ReadingAppearance,
} from './reading-appearance.ts';

/** The page's own sizes at step 3: the translation at `md`, the source at `base`. */
const TARGET = { size: 17, leading: 24 };
const SOURCE = { size: 14, leading: 22 };

export interface LineStyle {
  fontSize: number;
  lineHeight: number;
  color?: string;
}

export interface ReadingStyle {
  /** The block's ground, already at its opacity; null draws on the page. */
  ground: string | null;
  /** The scheme the lines are drawn in. */
  scheme: ColorScheme;
  target: LineStyle & { fontWeight: '400' | '500' | '600' | '700' };
  source: LineStyle;
  speakerColor: string | null;
  timeColor: string | null;
  textAlign: 'left' | 'center';
}

function line(
  base: { size: number; leading: number },
  scale: number,
  leading: number,
  color: string | null,
): LineStyle {
  const fontSize = Math.round(base.size * scale);
  // Never tighter than the glyphs: a compact leading on a large step still clears.
  const lineHeight = Math.max(fontSize + 2, Math.round(base.leading * scale * leading));
  return color ? { fontSize, lineHeight, color } : { fontSize, lineHeight };
}

export function readingStyle(
  appearance: ReadingAppearance,
  textSize: number,
  pageScheme: ColorScheme,
): ReadingStyle {
  const scale = textSizeScale(textSize);
  const leading = LEADING_FACTOR[appearance.lineHeight];
  const scheme = drawnScheme(appearance, pageScheme);
  const ground = groundColor(appearance.background, scheme);
  return {
    ground: ground ? withOpacity(ground, appearance.backgroundOpacity) : null,
    scheme,
    target: {
      ...line(TARGET, scale, leading, inkColor(appearance, 'targetColor', pageScheme)),
      fontWeight: WEIGHT_VALUE[appearance.targetWeight],
    },
    source: line(SOURCE, scale, leading, inkColor(appearance, 'sourceColor', pageScheme)),
    speakerColor: inkColor(appearance, 'speakerColor', pageScheme),
    timeColor: inkColor(appearance, 'timeColor', pageScheme),
    textAlign: appearance.align === 'center' ? 'center' : 'left',
  };
}
