/**
 * The colours a reader may give the transcript, held as values because a reader's
 * choice is drawn with a `style`, not a class.
 *
 * The presets are web's (`apps/web/src/lib/reading-appearance.ts`), pair for pair, so a
 * look chosen on one reads the same on the other; web's spec holds every ink at 4.5:1
 * on the surface and on every ground preset of its scheme. The default inks are the
 * tokens the transcript already draws with, read from the palette rather than copied,
 * so a token change cannot leave the contrast readout measuring the old colour.
 *
 * Kept in a `theme*` module: the style gate exempts the palette's own home, and this is
 * a palette.
 */

import { palettes, type ColorScheme } from '@chatofy/ui';

export interface ColorPair {
  readonly light: string;
  readonly dark: string;
}

/** Text colours, each solved against `surface` and every ground of its scheme. */
export const INK_PRESETS = {
  muted: { light: '#57534E', dark: '#C4BFBA' },
  amber: { light: '#8A4B00', dark: '#F2B54B' },
  yellow: { light: '#6E5600', dark: '#FFE066' },
  rose: { light: '#B4234A', dark: '#F59AB0' },
  violet: { light: '#6B3FC2', dark: '#C3A6F7' },
  sky: { light: '#0B5FA0', dark: '#7CC4F5' },
  emerald: { light: '#0F6B3E', dark: '#6FD39E' },
} as const satisfies Record<string, ColorPair>;

/** Backgrounds: the first three follow the theme, the last three are one colour in both. */
export const GROUND_PRESETS = {
  cream: { light: '#FBF6EA', dark: '#221D16' },
  mist: { light: '#EEF3F8', dark: '#151B22' },
  sage: { light: '#EEF5EF', dark: '#141C17' },
  black: { light: '#000000', dark: '#000000' },
  navy: { light: '#0B1B33', dark: '#0B1B33' },
  white: { light: '#FFFFFF', dark: '#FFFFFF' },
} as const satisfies Record<string, ColorPair>;

/** The four ink slots, in the order the panel lists them. */
export const INK_SLOTS = ['targetColor', 'sourceColor', 'speakerColor', 'timeColor'] as const;
export type InkSlot = (typeof INK_SLOTS)[number];

/**
 * What each slot is drawn with when nobody picked a colour: the translation in `text`,
 * the words as spoken in `prose`, a name and a time in `muted-foreground`.
 */
const DEFAULT_INK_TOKEN: Record<InkSlot, 'text' | 'textSecondary' | 'textMuted'> = {
  targetColor: 'text',
  sourceColor: 'textSecondary',
  speakerColor: 'textMuted',
  timeColor: 'textMuted',
};

export function defaultInk(slot: InkSlot, scheme: ColorScheme): string {
  return palettes[scheme][DEFAULT_INK_TOKEN[slot]];
}

/** The page ground the transcript sits on, which a translucent background mixes with. */
export function pageGround(scheme: ColorScheme): string {
  return palettes[scheme].bg;
}
