import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_DISPLAY_SETTINGS,
  displayPatch,
  displaySettingsFrom,
  snapTextSize,
} from './reading-display-preferences.ts';

describe('displaySettingsFrom', () => {
  it('reads the defaults from an empty reading object', () => {
    assert.deepEqual(displaySettingsFrom({}), DEFAULT_DISPLAY_SETTINGS);
  });

  it('keeps every readable field and drops only the unreadable one', () => {
    const settings = displaySettingsFrom({
      displayMode: 'list',
      paneLayout: 'sideways',
      speakerLabels: false,
      transcriptOrder: 'newest-first',
      textSize: 7,
      appearance: { theme: 'sepia' },
    });
    assert.equal(settings.displayMode, 'list');
    assert.equal(settings.paneLayout, 'row');
    assert.equal(settings.speakerLabels, false);
    assert.equal(settings.transcriptOrder, 'newest-first');
    assert.equal(settings.textSize, 7);
  });
});

describe('snapTextSize', () => {
  it('snaps onto the ten steps', () => {
    assert.equal(snapTextSize(0), 1);
    assert.equal(snapTextSize(4.4), 4);
    assert.equal(snapTextSize(42), 10);
    assert.equal(snapTextSize('big'), 3);
  });
});

describe('displayPatch', () => {
  it('names only the changed field, so web’s appearance stays', () => {
    assert.deepEqual(displayPatch({ freeScroll: true }), { reading: { freeScroll: true } });
  });
});
