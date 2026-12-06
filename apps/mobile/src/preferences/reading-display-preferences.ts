/**
 * How a live transcript is laid out — web's Display settings — as the account's
 * preferences document keeps them, under its `reading` object.
 *
 * `reading` is web-owned: web whitelists it (`apps/web/src/lib/translate-settings.ts`,
 * `readingSettingsSchema`), and the contract only bounds it as a plain object. The
 * phone reads the seven display fields with the same values and defaults, each on its
 * own, so one unreadable value costs that field only. A write names only the field
 * that changed: the API merges `reading` one level deep, so the rest of the object
 * (web's appearance and caption stage) is left as it is.
 */

import type { UserPreferences, UserPreferencesPatch } from '@chatofy/types';

export type DisplayMode = 'split' | 'list';
export type PaneLayout = 'row' | 'column';
export type TranscriptOrder = 'oldest-first' | 'newest-first';

export interface DisplaySettings {
  displayMode: DisplayMode;
  paneLayout: PaneLayout;
  speakerLabels: boolean;
  translationOnly: boolean;
  freeScroll: boolean;
  transcriptOrder: TranscriptOrder;
  /** A step from 1 to {@link TEXT_SIZE_STEPS}; 3 is the transcript's own size. */
  textSize: number;
}

/** Web's ten reading sizes, `TEXT_SIZE_SCALES`. */
export const TEXT_SIZE_STEPS = 10;

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  displayMode: 'split',
  paneLayout: 'row',
  speakerLabels: true,
  translationOnly: false,
  freeScroll: false,
  transcriptOrder: 'oldest-first',
  textSize: 3,
};

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Snapped onto the steps, as web snaps it: off the grid would sit between two stops. */
export function snapTextSize(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_DISPLAY_SETTINGS.textSize;
  }
  return Math.round(Math.min(TEXT_SIZE_STEPS, Math.max(1, value)));
}

export function displaySettingsFrom(reading: UserPreferences['reading']): DisplaySettings {
  const d = DEFAULT_DISPLAY_SETTINGS;
  return {
    displayMode: oneOf(reading['displayMode'], ['split', 'list'], d.displayMode),
    paneLayout: oneOf(reading['paneLayout'], ['row', 'column'], d.paneLayout),
    speakerLabels: bool(reading['speakerLabels'], d.speakerLabels),
    translationOnly: bool(reading['translationOnly'], d.translationOnly),
    freeScroll: bool(reading['freeScroll'], d.freeScroll),
    transcriptOrder: oneOf(
      reading['transcriptOrder'],
      ['oldest-first', 'newest-first'],
      d.transcriptOrder,
    ),
    textSize: snapTextSize(reading['textSize']),
  };
}

/** The patch that stores one display change, naming only that field. */
export function displayPatch(change: Partial<DisplaySettings>): UserPreferencesPatch {
  return { reading: { ...change } };
}
