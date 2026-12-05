/**
 * How the transcript LOOKS to one reader — colours, face, spacing, weight, alignment,
 * whether turns carry a time — and the contrast each ink has on its ground.
 *
 * The same shape and rules as web's `lib/reading-appearance.ts`: a colour is
 * `'default'`, a preset name, or a six-digit hex; presets are pairs, one per theme; a
 * ground that is one colour in both themes decides its own scheme from its luminance,
 * so default inks inside it flip to that scheme's. A custom colour is measured against
 * the ground as drawn (composited at its opacity) and warned about, never refused.
 *
 * Two of these live in the display settings: the page's and the stage's (the
 * full-screen captions).
 */

import type { ColorScheme } from '@chatofy/ui';
import {
  GROUND_PRESETS,
  INK_PRESETS,
  INK_SLOTS,
  defaultInk,
  pageGround,
  type InkSlot,
} from '../ui/theme-reading-palette.ts';
import {
  composite,
  contrastRatio,
  isHexColor,
  luminance,
  type HexColor,
} from './color-contrast.ts';

export { INK_SLOTS, type InkSlot };

/** The floor every preset is held to and every custom colour is measured against. */
export const READABLE_CONTRAST = 4.5;

export type InkPreset = keyof typeof INK_PRESETS;
export type GroundPreset = keyof typeof GROUND_PRESETS;
export type InkChoice = 'default' | InkPreset | HexColor;
export type GroundChoice = 'default' | GroundPreset | HexColor;

export const READING_FONTS = ['sans', 'serif', 'mono', 'legible'] as const;
export const READING_LEADINGS = ['compact', 'normal', 'relaxed'] as const;
export const READING_WEIGHTS = ['regular', 'medium', 'semibold', 'bold'] as const;
export const READING_ALIGNS = ['start', 'center'] as const;
/** The background opacity slider's stops, in percent. */
export const OPACITY_STEP = 5;

export type ReadingFont = (typeof READING_FONTS)[number];
export type ReadingLeading = (typeof READING_LEADINGS)[number];
export type ReadingWeight = (typeof READING_WEIGHTS)[number];
export type ReadingAlign = (typeof READING_ALIGNS)[number];

export interface ReadingAppearance {
  sourceColor: InkChoice;
  targetColor: InkChoice;
  timeColor: InkChoice;
  speakerColor: InkChoice;
  background: GroundChoice;
  /** 0..100 in {@link OPACITY_STEP}s. Only read when there is a background. */
  backgroundOpacity: number;
  font: ReadingFont;
  lineHeight: ReadingLeading;
  /** The translation line's weight. `medium` is what it has always been. */
  targetWeight: ReadingWeight;
  align: ReadingAlign;
  showTime: boolean;
}

/** The page's look before anybody changes it: exactly the transcript as it was. */
export const DEFAULT_READING_APPEARANCE: ReadingAppearance = Object.freeze({
  sourceColor: 'default',
  targetColor: 'default',
  timeColor: 'default',
  speakerColor: 'default',
  background: 'default',
  backgroundOpacity: 100,
  font: 'sans',
  lineHeight: 'normal',
  targetWeight: 'medium',
  align: 'start',
  showTime: true,
});

/** Multipliers on the line height each leading names. */
export const LEADING_FACTOR: Record<ReadingLeading, number> = {
  compact: 0.9,
  normal: 1,
  relaxed: 1.2,
};

/** CSS-style numeric weights, as React Native's `fontWeight` takes them. */
export const WEIGHT_VALUE: Record<ReadingWeight, '400' | '500' | '600' | '700'> = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
};

const isInkPreset = (value: string): value is InkPreset => Object.hasOwn(INK_PRESETS, value);
const isGroundPreset = (value: string): value is GroundPreset =>
  Object.hasOwn(GROUND_PRESETS, value);

function pick<T extends string>(options: readonly T[], value: unknown, fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

function inkChoice(value: unknown, fallback: InkChoice): InkChoice {
  if (value === 'default') return 'default';
  if (typeof value !== 'string') return fallback;
  if (isInkPreset(value)) return value;
  return isHexColor(value) ? (value.toLowerCase() as HexColor) : fallback;
}

function groundChoice(value: unknown, fallback: GroundChoice): GroundChoice {
  if (value === 'default') return 'default';
  if (typeof value !== 'string') return fallback;
  if (isGroundPreset(value)) return value;
  return isHexColor(value) ? (value.toLowerCase() as HexColor) : fallback;
}

/**
 * A stored appearance, field by field over `defaults`: one value this build cannot
 * represent costs that value and nothing else.
 */
export function parseReadingAppearance(
  raw: unknown,
  defaults: ReadingAppearance,
): ReadingAppearance {
  const stored = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const opacity = stored['backgroundOpacity'];
  return {
    sourceColor: inkChoice(stored['sourceColor'], defaults.sourceColor),
    targetColor: inkChoice(stored['targetColor'], defaults.targetColor),
    timeColor: inkChoice(stored['timeColor'], defaults.timeColor),
    speakerColor: inkChoice(stored['speakerColor'], defaults.speakerColor),
    background: groundChoice(stored['background'], defaults.background),
    backgroundOpacity:
      typeof opacity === 'number' && Number.isFinite(opacity)
        ? Math.round(Math.min(100, Math.max(0, opacity)) / OPACITY_STEP) * OPACITY_STEP
        : defaults.backgroundOpacity,
    font: pick(READING_FONTS, stored['font'], defaults.font),
    lineHeight: pick(READING_LEADINGS, stored['lineHeight'], defaults.lineHeight),
    targetWeight: pick(READING_WEIGHTS, stored['targetWeight'], defaults.targetWeight),
    align: pick(READING_ALIGNS, stored['align'], defaults.align),
    showTime: typeof stored['showTime'] === 'boolean' ? stored['showTime'] : defaults.showTime,
  };
}

/** Exactly the appearance fields of something that carries more (the stage profile). */
export function pickReadingAppearance(value: ReadingAppearance): ReadingAppearance {
  return parseReadingAppearance(value, value);
}

/**
 * Below this opacity a ground is mostly the page showing through, and forcing its
 * scheme would put light ink on what is drawn as a light grey.
 */
const FORCED_SCHEME_OPACITY = 60;

/** The scheme a ground forces on what it paints, or null when it follows the theme. */
export function groundScheme(choice: GroundChoice, opacity = 100): ColorScheme | null {
  if (choice === 'default' || opacity < FORCED_SCHEME_OPACITY) return null;
  const pair = isGroundPreset(choice) ? GROUND_PRESETS[choice] : { light: choice, dark: choice };
  if (pair.light !== pair.dark) return null;
  return luminance(pair.light) < 0.18 ? 'dark' : 'light';
}

/** The scheme the transcript is drawn in: the ground's own, else the page's. */
export function drawnScheme(appearance: ReadingAppearance, pageScheme: ColorScheme): ColorScheme {
  return groundScheme(appearance.background, appearance.backgroundOpacity) ?? pageScheme;
}

/** A ground's colour in one scheme, or null for "the page's own". */
export function groundColor(choice: GroundChoice, scheme: ColorScheme): string | null {
  if (choice === 'default') return null;
  return isGroundPreset(choice) ? GROUND_PRESETS[choice][scheme] : choice;
}

/**
 * The colour to draw one ink with, or null when the token class already draws it
 * right: the default ink on a ground that does not force a scheme.
 */
export function inkColor(
  appearance: ReadingAppearance,
  slot: InkSlot,
  pageScheme: ColorScheme,
): string | null {
  const scheme = drawnScheme(appearance, pageScheme);
  const choice = appearance[slot];
  if (choice === 'default') return scheme === pageScheme ? null : defaultInk(slot, scheme);
  return isInkPreset(choice) ? INK_PRESETS[choice][scheme] : choice;
}

export interface InkContrast {
  /** Against the ground as drawn in the scheme on screen now. */
  ratio: number;
  /** Under the floor in the theme NOT on screen: a custom hex applies in both. */
  failsInOtherScheme: boolean;
}

function measure(appearance: ReadingAppearance, slot: InkSlot, pageScheme: ColorScheme): number {
  const scheme = drawnScheme(appearance, pageScheme);
  const page = pageGround(pageScheme);
  const ground = groundColor(appearance.background, scheme);
  const drawn = ground ? composite(ground, page, appearance.backgroundOpacity / 100) : page;
  const choice = appearance[slot];
  const ink =
    choice === 'default'
      ? defaultInk(slot, scheme)
      : isInkPreset(choice)
        ? INK_PRESETS[choice][scheme]
        : choice;
  return contrastRatio(ink, drawn);
}

/** How readable one ink is on this appearance's ground. */
export function inkContrast(
  appearance: ReadingAppearance,
  slot: InkSlot,
  pageScheme: ColorScheme,
): InkContrast {
  const other: ColorScheme = pageScheme === 'light' ? 'dark' : 'light';
  return {
    ratio: measure(appearance, slot, pageScheme),
    failsInOtherScheme: measure(appearance, slot, other) < READABLE_CONTRAST,
  };
}
