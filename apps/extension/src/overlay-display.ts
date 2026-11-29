/**
 * How the overlay draws the transcript on this screen: text size, translation
 * only, speaker labels, timestamps, which end the newest line is at, and how
 * opaque the panel is.
 *
 * Stored in `chrome.storage.local`, never in the account's `reading` document,
 * and not cleared on sign-out. It is a fact about this screen rather than about
 * the person: the same reader wants larger text on a laptop across the room than
 * on the monitor in front of them. That is the same footing as site enablement.
 *
 * The content script reads and follows this key itself, so the module imports
 * nothing from `@chatofy/types` or `@chatofy/ui`: it is in the bundle injected
 * into every meeting page, and must stay small.
 */

const OVERLAY_DISPLAY_KEY = 'chatofy.overlayDisplay';

/** Smallest to largest, so a step up or down is a step along this list. */
export const TEXT_SIZES = ['sm', 'md', 'lg', 'xl'] as const;
export type OverlayTextSize = (typeof TEXT_SIZES)[number];

export const OVERLAY_ORDERS = ['newestBottom', 'newestTop'] as const;
export type OverlayOrder = (typeof OVERLAY_ORDERS)[number];

export interface OverlayDisplay {
  textSize: OverlayTextSize;
  /** Hide what was heard and show only the translation. */
  translationOnly: boolean;
  /** The "You" / "Them" label on each turn. The side's colour rule stays either way. */
  speakerLabels: boolean;
  /** The clock time each turn began, before it. */
  timestamps: boolean;
  order: OverlayOrder;
  /** The panel's alpha, between {@link BACKGROUND_OPACITY_MIN} and 1. */
  backgroundOpacity: number;
}

/**
 * The lowest panel alpha a reader can choose.
 *
 * A contrast decision, not taste. The panel is composited over a video frame
 * nobody can predict, so the worst case is pure white behind it, and a token
 * check cannot see a composited opacity — that blind spot once put a dimmed
 * history row at 4.07:1. Over white, muted text (`#A8A29E`, the source line and
 * the speaker label) holds 4.5:1 only from about 0.81 up: 0.80 gives 4.42:1,
 * 0.82 gives 4.76:1. `overlay-invariants.spec.ts` composites the floor over white
 * and asserts it.
 */
export const BACKGROUND_OPACITY_MIN = 0.82;
export const BACKGROUND_OPACITY_MAX = 1;
/** Small enough to feel continuous, coarse enough that every stop is a whole percent. */
export const BACKGROUND_OPACITY_STEP = 0.02;

/**
 * Today's overlay, exactly: the sizes it always drew, both lines, labels on, no
 * time, newest at the bottom, and the alpha of `overlay.bg` in the shared tokens.
 * Written out rather than read from the token so this module stays out of the UI
 * package; `overlay-display.spec.ts` holds the two equal.
 */
export const DEFAULT_OVERLAY_DISPLAY: OverlayDisplay = {
  textSize: 'md',
  translationOnly: false,
  speakerLabels: true,
  timestamps: false,
  order: 'newestBottom',
  backgroundOpacity: 0.94,
};

/**
 * An opacity on the slider's grid and inside its range.
 *
 * Snapped as well as clamped, because the value reaches the page as a number
 * someone might have written by hand, and the slider can only show its own stops.
 */
export function clampBackgroundOpacity(value: number): number {
  const clamped = Math.min(BACKGROUND_OPACITY_MAX, Math.max(BACKGROUND_OPACITY_MIN, value));
  const steps = Math.round((clamped - BACKGROUND_OPACITY_MIN) / BACKGROUND_OPACITY_STEP);
  // Rounded to two places: 0.82 + 6 × 0.02 is 0.9399999… in floating point.
  return Number(
    Math.min(
      BACKGROUND_OPACITY_MAX,
      BACKGROUND_OPACITY_MIN + steps * BACKGROUND_OPACITY_STEP,
    ).toFixed(2),
  );
}

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value);

/**
 * The stored value, validated field by field.
 *
 * Field by field rather than all or nothing, like the mic processing switches in
 * `settings.ts`: a value with one bad field keeps every good one, and something
 * that is not an object at all reads as the defaults. Storage is JSON a newer or
 * older build may have written, read on a page that is not ours, so nothing here
 * may throw.
 */
export function parseOverlayDisplay(value: unknown): OverlayDisplay {
  const raw = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const flag = (key: 'translationOnly' | 'speakerLabels' | 'timestamps'): boolean => {
    const stored = raw[key];
    return typeof stored === 'boolean' ? stored : DEFAULT_OVERLAY_DISPLAY[key];
  };
  const opacity = raw.backgroundOpacity;
  return {
    textSize: isOneOf(TEXT_SIZES, raw.textSize) ? raw.textSize : DEFAULT_OVERLAY_DISPLAY.textSize,
    translationOnly: flag('translationOnly'),
    speakerLabels: flag('speakerLabels'),
    timestamps: flag('timestamps'),
    order: isOneOf(OVERLAY_ORDERS, raw.order) ? raw.order : DEFAULT_OVERLAY_DISPLAY.order,
    // Out of range is clamped rather than dropped: a reader who chose "as clear
    // as possible" keeps the clearest the floor allows, not the default.
    backgroundOpacity:
      typeof opacity === 'number' && Number.isFinite(opacity)
        ? clampBackgroundOpacity(opacity)
        : DEFAULT_OVERLAY_DISPLAY.backgroundOpacity,
  };
}

/** One step smaller or larger, staying put at either end. */
export function stepTextSize(size: OverlayTextSize, delta: 1 | -1): OverlayTextSize {
  const index = TEXT_SIZES.indexOf(size) + delta;
  return TEXT_SIZES[Math.min(TEXT_SIZES.length - 1, Math.max(0, index))] ?? size;
}

export async function loadOverlayDisplay(): Promise<OverlayDisplay> {
  const stored = await chrome.storage.local.get(OVERLAY_DISPLAY_KEY);
  return parseOverlayDisplay(stored[OVERLAY_DISPLAY_KEY]);
}

/** The last save in this context, so the next one reads what it wrote. */
let saving: Promise<unknown> = Promise.resolve();

/**
 * Change some fields and keep the rest. Returns what was written.
 *
 * The patch is parsed with the stored value, so a caller cannot write an
 * opacity below the contrast floor or a size the overlay has no rule for.
 *
 * Saves in one context run one after another. Each is a read then a write, and
 * two switches flipped in quick succession would otherwise both read the old
 * value, and the second write would undo the first.
 */
export function saveOverlayDisplay(patch: Partial<OverlayDisplay>): Promise<OverlayDisplay> {
  const run = saving.then(async () => {
    const current = await loadOverlayDisplay();
    const next = parseOverlayDisplay({ ...current, ...patch });
    await chrome.storage.local.set({ [OVERLAY_DISPLAY_KEY]: next });
    return next;
  });
  // A failed save must not wedge every later one behind it.
  saving = run.catch(() => undefined);
  return run;
}

/**
 * Calls back with the display as stored now whenever any context wrote it: the
 * Settings page, or the overlay's own size buttons on another meeting tab.
 * Returns the unsubscribe.
 */
export function followOverlayDisplay(onChange: (display: OverlayDisplay) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'local') return;
    const change = changes[OVERLAY_DISPLAY_KEY];
    if (!change) return;
    onChange(parseOverlayDisplay(change.newValue));
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
