/**
 * How the translate screen draws a conversation: web's display settings (the gear's
 * Arrangement, Text & colour and Captions tabs), field for field, read from and written
 * to the account's `reading` object — the one web, Settings › Translation and this
 * screen share.
 *
 * The seven arrangement fields come from `reading-display-preferences.ts`; this adds
 * the two objects web keeps beside them, `appearance` and `stage`, parsed as web's
 * `readingSettingsSchema` parses them: field by field over the defaults, so one value
 * this build cannot represent costs that value and nothing else. A write names only
 * what changed; the API merges `reading` one level deep, so an `appearance` or `stage`
 * write carries that whole object, as web's does.
 */

import type { UserPreferences, UserPreferencesPatch } from '@chatofy/types';
import {
  DEFAULT_DISPLAY_SETTINGS as DEFAULT_ARRANGEMENT,
  TEXT_SIZE_STEPS,
  displaySettingsFrom,
  type DisplayMode,
  type DisplaySettings as Arrangement,
  type PaneLayout,
  type TranscriptOrder,
} from '../preferences/reading-display-preferences.ts';
import {
  DEFAULT_READING_APPEARANCE,
  parseReadingAppearance,
  pickReadingAppearance,
  type ReadingAppearance,
} from './reading-appearance.ts';

export { TEXT_SIZE_STEPS, type DisplayMode, type PaneLayout, type TranscriptOrder };

/**
 * The reading sizes, as multipliers of the type scale — web's ten steps. Step 3 is
 * 1x, the size the transcript has always been, and the default.
 */
export const TEXT_SIZE_SCALES = [0.85, 0.925, 1, 1.1, 1.2, 1.3, 1.45, 1.6, 1.8, 2] as const;

/** The stage's look: its own appearance and text size, or the page's (`followPage`). */
export interface StageAppearance extends ReadingAppearance {
  followPage: boolean;
  /** 1..10 into {@link TEXT_SIZE_SCALES}, like the page's. */
  textSize: number;
}

export interface DisplaySettings extends Arrangement {
  appearance: ReadingAppearance;
  stage: StageAppearance;
}

/** Captions, not a page: black ground, bold translation, text three steps up. */
export const DEFAULT_STAGE_APPEARANCE: StageAppearance = Object.freeze({
  ...DEFAULT_READING_APPEARANCE,
  background: 'black',
  targetWeight: 'bold',
  followPage: false,
  textSize: 6,
});

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = Object.freeze({
  ...DEFAULT_ARRANGEMENT,
  appearance: DEFAULT_READING_APPEARANCE,
  stage: DEFAULT_STAGE_APPEARANCE,
});

/** Onto the printed grid, so a stored 3.5 or 40 is still a step that exists. */
export function snapTextSize(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.round(Math.min(TEXT_SIZE_STEPS, Math.max(1, value)));
}

/** The multiplier for a step. */
export function textSizeScale(step: number): number {
  return TEXT_SIZE_SCALES[snapTextSize(step, DEFAULT_ARRANGEMENT.textSize) - 1]!;
}

const asObject = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** The account's `reading` object as the screen draws it. */
export function parseDisplaySettings(reading: UserPreferences['reading']): DisplaySettings {
  const stored = asObject(reading);
  const storedStage = asObject(stored['stage']);
  return {
    ...displaySettingsFrom(stored),
    appearance: parseReadingAppearance(stored['appearance'], DEFAULT_READING_APPEARANCE),
    stage: {
      ...parseReadingAppearance(storedStage, DEFAULT_STAGE_APPEARANCE),
      followPage:
        typeof storedStage['followPage'] === 'boolean'
          ? storedStage['followPage']
          : DEFAULT_STAGE_APPEARANCE.followPage,
      textSize: snapTextSize(storedStage['textSize'], DEFAULT_STAGE_APPEARANCE.textSize),
    },
  };
}

/** The patch that stores a change, naming only the fields it touches. */
export function displaySettingsPatch(change: Partial<DisplaySettings>): UserPreferencesPatch {
  return { reading: { ...change } };
}

/** What the stage draws with, after `followPage`. */
export function effectiveStageAppearance(settings: DisplaySettings): {
  appearance: ReadingAppearance;
  textSize: number;
} {
  if (settings.stage.followPage) {
    return { appearance: settings.appearance, textSize: settings.textSize };
  }
  return { appearance: pickReadingAppearance(settings.stage), textSize: settings.stage.textSize };
}

/** Whether the transcript is drawn as two panes: `split`, unless only translations show. */
export function drawsSplit(settings: DisplaySettings): boolean {
  return settings.displayMode === 'split' && !settings.translationOnly;
}

/** The phone's old three reading sizes on the shared scale: 1×, about 1.2×, about 1.45×. */
const OLD_SIZE_STEP: Readonly<Record<string, number>> = { regular: 3, large: 5, largest: 7 };

/**
 * The account step a size this phone once kept locally maps to; null when there is
 * nothing to carry: no old size, the account already has one, or the old size is the
 * account's default anyway.
 */
export function migratedTextSize(stored: string | null, accountHasSize: boolean): number | null {
  if (stored === null || accountHasSize) return null;
  const step = OLD_SIZE_STEP[stored];
  return step === undefined || step === DEFAULT_ARRANGEMENT.textSize ? null : step;
}
