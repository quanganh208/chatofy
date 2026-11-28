/**
 * How large the transcript is drawn on the phone: three steps of the shared type scale.
 *
 * Web's reading appearance is a web-owned schema under the account's `reading` field,
 * so the phone does not write into it; this is kept on the phone. Each step names
 * token sizes for the two lines — the translation stays the larger, at every step.
 */

export type ReadingSize = 'regular' | 'large' | 'largest';

export const READING_SIZES: readonly ReadingSize[] = ['regular', 'large', 'largest'];

/** The classes for the translation and the source line at each step. */
export const READING_CLASSES: Record<ReadingSize, { translation: string; source: string }> = {
  regular: { translation: 'text-md leading-6', source: 'text-base leading-6' },
  large: { translation: 'text-lg leading-8', source: 'text-md leading-6' },
  largest: { translation: 'text-xl leading-10', source: 'text-lg leading-8' },
};

export function nextReadingSize(size: ReadingSize): ReadingSize {
  return READING_SIZES[(READING_SIZES.indexOf(size) + 1) % READING_SIZES.length] ?? 'regular';
}

export function parseReadingSize(raw: unknown): ReadingSize {
  return READING_SIZES.find((size) => size === raw) ?? 'regular';
}
