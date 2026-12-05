import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_DISPLAY_SETTINGS,
  DEFAULT_STAGE_APPEARANCE,
  displaySettingsPatch,
  drawsSplit,
  effectiveStageAppearance,
  migratedTextSize,
  parseDisplaySettings,
  textSizeScale,
} from './display-settings.ts';

describe('parseDisplaySettings', () => {
  it('reads an empty reading object as web defaults', () => {
    assert.deepEqual(parseDisplaySettings({}), DEFAULT_DISPLAY_SETTINGS);
  });

  it('keeps readable fields and drops the rest, one by one', () => {
    const parsed = parseDisplaySettings({
      displayMode: 'list',
      textSize: 40,
      appearance: { align: 'center', font: 'nope' },
      stage: { followPage: true, textSize: 2.6 },
    });
    assert.equal(parsed.displayMode, 'list');
    assert.equal(parsed.textSize, 10);
    assert.equal(parsed.appearance.align, 'center');
    assert.equal(parsed.appearance.font, 'sans');
    assert.equal(parsed.stage.followPage, true);
    assert.equal(parsed.stage.textSize, 3);
    assert.equal(parsed.stage.background, DEFAULT_STAGE_APPEARANCE.background);
  });
});

describe('display helpers', () => {
  it('writes only the fields that changed under reading', () => {
    assert.deepEqual(displaySettingsPatch({ freeScroll: true }), { reading: { freeScroll: true } });
  });

  it('draws two panes only for split without translation-only', () => {
    assert.equal(drawsSplit(DEFAULT_DISPLAY_SETTINGS), true);
    assert.equal(drawsSplit({ ...DEFAULT_DISPLAY_SETTINGS, translationOnly: true }), false);
    assert.equal(drawsSplit({ ...DEFAULT_DISPLAY_SETTINGS, displayMode: 'list' }), false);
  });

  it('gives the stage its own look unless it follows the page', () => {
    assert.equal(effectiveStageAppearance(DEFAULT_DISPLAY_SETTINGS).textSize, 6);
    const follow = {
      ...DEFAULT_DISPLAY_SETTINGS,
      stage: { ...DEFAULT_STAGE_APPEARANCE, followPage: true },
    };
    assert.equal(effectiveStageAppearance(follow).textSize, DEFAULT_DISPLAY_SETTINGS.textSize);
    assert.equal(effectiveStageAppearance(follow).appearance.background, 'default');
  });

  it('maps step 3 to the page size', () => {
    assert.equal(textSizeScale(3), 1);
    assert.equal(textSizeScale(10), 2);
  });
});

describe('migratedTextSize', () => {
  it('carries an old larger size onto the shared scale once', () => {
    assert.equal(migratedTextSize('large', false), 5);
    assert.equal(migratedTextSize('largest', false), 7);
  });

  it('writes nothing for the default, an unknown value, no old size, or an account size', () => {
    assert.equal(migratedTextSize('regular', false), null);
    assert.equal(migratedTextSize('huge', false), null);
    assert.equal(migratedTextSize(null, false), null);
    assert.equal(migratedTextSize('largest', true), null);
  });
});
