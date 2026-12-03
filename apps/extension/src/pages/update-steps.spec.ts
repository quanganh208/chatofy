import { describe, expect, it } from 'vitest';
import { UPDATE_STEP_COUNT, updateEntry, updateProgress, type UpdateRunKind } from './update-steps';

describe('where the update page starts', () => {
  const base = {
    canEdit: true,
    hasSavedFolder: true,
    access: 'granted',
    startRequested: true,
  } as const;

  it('says the browser cannot before anything else', () => {
    expect(updateEntry({ ...base, canEdit: false })).toBe('unsupported');
  });

  it('opens on the guide when no folder is saved, even when asked to start', () => {
    expect(updateEntry({ ...base, hasSavedFolder: false, access: null })).toBe('first-run');
  });

  it('starts on arrival only from the popup, with a saved folder Chrome still lets it write', () => {
    expect(updateEntry(base)).toBe('auto-start');
  });

  it('waits for one click when Chrome would have to ask again', () => {
    for (const access of ['prompt', 'denied', null] as const) {
      expect(updateEntry({ ...base, access })).toBe('saved');
    }
  });

  it('waits for one click when opened from anywhere but the popup’s notice', () => {
    expect(updateEntry({ ...base, startRequested: false })).toBe('saved');
  });
});

describe('the update’s progress', () => {
  it('names each step in words and only moves forward', () => {
    const kinds: UpdateRunKind[] = ['choosing', 'checking', 'downloading', 'installing', 'done'];
    const views = kinds.map(updateProgress);
    expect(views.map((view) => view.step)).toEqual([1, 1, 2, 3, 3]);
    expect(views.map((view) => view.label)).toEqual([
      'extension.update.choosing',
      'extension.update.checking',
      'extension.update.downloading',
      'extension.update.installing',
      'extension.update.restarting',
    ]);
    for (let at = 1; at < views.length; at += 1) {
      expect(views[at]!.percent).toBeGreaterThan(views[at - 1]!.percent);
    }
    expect(views.at(-1)!.percent).toBe(100);
    expect(Math.max(...views.map((view) => view.step))).toBe(UPDATE_STEP_COUNT);
  });
});
