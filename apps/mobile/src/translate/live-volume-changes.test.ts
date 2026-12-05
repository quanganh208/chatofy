import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { volumePushes, volumesOf } from './live-volume-changes.ts';

describe('live volume pushes', () => {
  const base = volumesOf(() => 1);

  it('pushes nothing when no volume moved', () => {
    assert.deepEqual(
      volumePushes(
        base,
        volumesOf(() => 1),
        'vi',
      ),
      [],
    );
  });

  it('moves only the language whose volume changed', () => {
    const after = volumesOf((language) => (language === 'en' ? 0.25 : 1));
    assert.deepEqual(volumePushes(base, after, 'vi'), [{ volume: 0.25, language: 'en' }]);
  });

  it('also moves the untagged stage when the one-way target changed', () => {
    const after = volumesOf((language) => (language === 'vi' ? 0.25 : 1));
    assert.deepEqual(volumePushes(base, after, 'vi'), [
      { volume: 0.25, language: 'vi' },
      { volume: 0.25 },
    ]);
  });
});
