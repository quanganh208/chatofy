/**
 * Web's speed presets (`apps/web/src/lib/translate-settings.ts`), so Settings,
 * the overlay and web all offer the same six. Lives apart from both surfaces
 * because one is React and the other a content script that must not bundle it.
 */
export const SPEED_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

/**
 * The preset nearest a stored rate. A rate web or an older build stored off the
 * grid (0.9) would otherwise leave the control with nothing selected, which
 * reads as a control that lost its value. Display only: nothing is written back.
 */
export function nearestPreset(speed: number): number {
  let nearest: number = SPEED_PRESETS[0];
  for (const preset of SPEED_PRESETS) {
    if (Math.abs(preset - speed) < Math.abs(nearest - speed)) nearest = preset;
  }
  return nearest;
}
