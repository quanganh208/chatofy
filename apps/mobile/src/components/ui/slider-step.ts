/** `raw` onto a slider's step grid and inside its bounds. */
export function snapToStep(raw: number, min: number, max: number, step: number): number {
  const bounded = Math.min(max, Math.max(min, raw));
  const snapped = min + Math.round((bounded - min) / step) * step;
  // Rounded to the step's own precision, so 0.1 steps do not read 0.30000000000000004.
  const decimals = (String(step).split('.')[1] ?? '').length;
  return Number(Math.min(max, Math.max(min, snapped)).toFixed(decimals));
}
