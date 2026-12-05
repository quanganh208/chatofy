/**
 * WCAG contrast for six-digit hex colours: the arithmetic behind the reading-colour
 * readout. Web's `lib/color-contrast.ts`, the same formulas, so a colour measured on
 * either reads the same ratio.
 */

const HEX = /^#[0-9a-f]{6}$/i;

export type HexColor = `#${string}`;

export function isHexColor(value: unknown): value is HexColor {
  return typeof value === 'string' && HEX.test(value);
}

function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}

/** Relative luminance, 0 (black) to 1 (white). */
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) =>
    v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast ratio of two colours, 1 to 21, whichever order they come in. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** `ink` laid over `ground` at `alpha` (0..1), as the eye sees the result. */
export function composite(ink: string, ground: string, alpha: number): HexColor {
  const [a, b] = [channels(ink), channels(ground)];
  return ('#' +
    a
      .map((value, i) => Math.round((value * alpha + b[i]! * (1 - alpha)) * 255))
      .map((value) => value.toString(16).padStart(2, '0'))
      .join('')) as HexColor;
}

/** `#rrggbbaa` for a colour drawn at `percent` opacity; the colour itself at 100. */
export function withOpacity(hex: string, percent: number): string {
  if (percent >= 100) return hex;
  const alpha = Math.round((Math.max(0, percent) / 100) * 255);
  return `${hex}${alpha.toString(16).padStart(2, '0')}`;
}
