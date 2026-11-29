import { overlay } from '@chatofy/ui';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BACKGROUND_OPACITY_MIN,
  DEFAULT_OVERLAY_DISPLAY,
  clampBackgroundOpacity,
  followOverlayDisplay,
  loadOverlayDisplay,
  parseOverlayDisplay,
  saveOverlayDisplay,
  stepTextSize,
  type OverlayDisplay,
} from './overlay-display';

/**
 * The overlay's display store: what an absent, partial or hand-edited value reads
 * as, the clamps, and that writes reach a follower in another context.
 */

const KEY = 'chatofy.overlayDisplay';
const store = new Map<string, unknown>();
type Listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;
const listeners = new Set<Listener>();

beforeEach(() => {
  store.clear();
  listeners.clear();
  (globalThis as { chrome?: unknown }).chrome = {
    storage: {
      local: {
        get: (key: string) => Promise.resolve(store.has(key) ? { [key]: store.get(key) } : {}),
        set: (items: Record<string, unknown>) => {
          const changes: Record<string, chrome.storage.StorageChange> = {};
          for (const [key, value] of Object.entries(items)) {
            changes[key] = { oldValue: store.get(key), newValue: value };
            store.set(key, value);
          }
          for (const listener of listeners) listener(changes, 'local');
          return Promise.resolve();
        },
      },
      onChanged: {
        addListener: (listener: Listener) => listeners.add(listener),
        removeListener: (listener: Listener) => listeners.delete(listener),
      },
    },
  };
});

describe('parseOverlayDisplay', () => {
  it('reads nothing stored as the overlay it always was', async () => {
    expect(parseOverlayDisplay(undefined)).toEqual(DEFAULT_OVERLAY_DISPLAY);
    expect(parseOverlayDisplay('nonsense')).toEqual(DEFAULT_OVERLAY_DISPLAY);
    expect(parseOverlayDisplay(null)).toEqual(DEFAULT_OVERLAY_DISPLAY);
    expect(await loadOverlayDisplay()).toEqual(DEFAULT_OVERLAY_DISPLAY);
  });

  /** The default alpha is written out here; the token is where it comes from. */
  it('defaults to the panel alpha the shared tokens draw', () => {
    const alpha = Number(/,\s*([\d.]+)\s*\)$/.exec(overlay.bg)?.[1]);
    expect(DEFAULT_OVERLAY_DISPLAY.backgroundOpacity).toBe(alpha);
  });

  it('costs a bad field only itself', () => {
    expect(
      parseOverlayDisplay({
        textSize: 'huge',
        translationOnly: 'yes',
        speakerLabels: false,
        timestamps: true,
        order: 'sideways',
        backgroundOpacity: '0.9',
      }),
    ).toEqual<OverlayDisplay>({
      ...DEFAULT_OVERLAY_DISPLAY,
      speakerLabels: false,
      timestamps: true,
    });
  });

  it('keeps every valid field', () => {
    const chosen: OverlayDisplay = {
      textSize: 'xl',
      translationOnly: true,
      speakerLabels: false,
      timestamps: true,
      order: 'newestTop',
      backgroundOpacity: 0.86,
    };
    expect(parseOverlayDisplay(chosen)).toEqual(chosen);
  });

  it('clamps an opacity below the contrast floor up to it', () => {
    expect(parseOverlayDisplay({ backgroundOpacity: 0.3 }).backgroundOpacity).toBe(
      BACKGROUND_OPACITY_MIN,
    );
    expect(parseOverlayDisplay({ backgroundOpacity: 4 }).backgroundOpacity).toBe(1);
    expect(parseOverlayDisplay({ backgroundOpacity: Number.NaN }).backgroundOpacity).toBe(0.94);
  });
});

describe('clampBackgroundOpacity', () => {
  it('snaps to the slider stops without floating-point residue', () => {
    expect(clampBackgroundOpacity(0.94)).toBe(0.94);
    expect(clampBackgroundOpacity(0.935)).toBe(0.94);
    expect(clampBackgroundOpacity(0.999)).toBe(1);
    expect(clampBackgroundOpacity(0)).toBe(BACKGROUND_OPACITY_MIN);
  });
});

describe('stepTextSize', () => {
  it('moves one size and stays put at either end', () => {
    expect(stepTextSize('md', 1)).toBe('lg');
    expect(stepTextSize('md', -1)).toBe('sm');
    expect(stepTextSize('xl', 1)).toBe('xl');
    expect(stepTextSize('sm', -1)).toBe('sm');
  });
});

describe('saving and following', () => {
  it('patches one field, keeps the rest, and tells a follower', async () => {
    store.set(KEY, { ...DEFAULT_OVERLAY_DISPLAY, timestamps: true });
    const seen: OverlayDisplay[] = [];
    const stop = followOverlayDisplay((display) => seen.push(display));

    const written = await saveOverlayDisplay({ textSize: 'lg' });
    expect(written).toEqual({ ...DEFAULT_OVERLAY_DISPLAY, timestamps: true, textSize: 'lg' });
    expect(store.get(KEY)).toEqual(written);
    expect(seen).toEqual([written]);

    stop();
    await saveOverlayDisplay({ textSize: 'sm' });
    expect(seen).toHaveLength(1);
  });

  it('refuses to write an opacity below the floor', async () => {
    const written = await saveOverlayDisplay({ backgroundOpacity: 0.5 });
    expect(written.backgroundOpacity).toBe(BACKGROUND_OPACITY_MIN);
  });

  it('ignores other keys and other areas', () => {
    const seen: OverlayDisplay[] = [];
    followOverlayDisplay((display) => seen.push(display));
    for (const listener of listeners) {
      listener({ 'chatofy.sites': { newValue: {} } }, 'local');
      listener({ [KEY]: { newValue: { textSize: 'xl' } } }, 'session');
    }
    expect(seen).toEqual([]);
  });

  /** Removing the key, as clearing extension data does, goes back to the defaults. */
  it('reads a removed value as the defaults', () => {
    const seen: OverlayDisplay[] = [];
    followOverlayDisplay((display) => seen.push(display));
    for (const listener of listeners) listener({ [KEY]: { oldValue: {} } }, 'local');
    expect(seen).toEqual([DEFAULT_OVERLAY_DISPLAY]);
  });
});

describe('saves in quick succession', () => {
  /** Two switches flipped before the first write landed both survive. */
  it('keeps both changes', async () => {
    await Promise.all([
      saveOverlayDisplay({ timestamps: true }),
      saveOverlayDisplay({ speakerLabels: false }),
    ]);
    expect(await loadOverlayDisplay()).toEqual({
      ...DEFAULT_OVERLAY_DISPLAY,
      timestamps: true,
      speakerLabels: false,
    });
  });
});
