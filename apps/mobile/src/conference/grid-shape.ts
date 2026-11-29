/**
 * How a call's tiles fill a phone held upright, the way a video-call app lays them
 * out: one fills the screen; two stack; three or four make a 2×2; five or six a 2×3.
 * Beyond six the tiles keep the 2-column shape at a fixed aspect and the grid scrolls.
 */

export interface GridShape {
  columns: number;
  rows: number;
  /** True when the tiles no longer fit and the grid scrolls at a fixed tile aspect. */
  scrolls: boolean;
}

export function gridShape(count: number): GridShape {
  const n = Math.max(1, count);
  if (n === 1) return { columns: 1, rows: 1, scrolls: false };
  if (n === 2) return { columns: 1, rows: 2, scrolls: false };
  if (n <= 4) return { columns: 2, rows: 2, scrolls: false };
  if (n <= 6) return { columns: 2, rows: 3, scrolls: false };
  return { columns: 2, rows: Math.ceil(n / 2), scrolls: true };
}

/** Splits `items` into rows of `columns`. */
export function rowsOf<T>(items: readonly T[], columns: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns));
  return rows;
}
