/**
 * The invite QR code, checked as web checks its own: a valid QR size, the finder
 * pattern every symbol has in its top-left corner (so a grid that is transposed,
 * inverted or off by one fails), and a path of row runs rather than one square each.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { qrMatrix } from './qr-matrix.ts';

const URL = 'https://chatofy.example.com/conference/cmw9ehun0005tg7kof8ai8vo';

describe('qrMatrix', () => {
  it('returns a square grid of a valid QR size', () => {
    const { size, modules } = qrMatrix(URL);
    assert.ok(size >= 21);
    // QR sizes are 17 + 4 * version.
    assert.equal((size - 17) % 4, 0);
    assert.equal(modules.length, size);
    assert.ok(modules.every((row) => row.length === size));
  });

  it('draws the 7x7 finder pattern in the top-left corner', () => {
    const { modules } = qrMatrix(URL);
    const row = (r: number) =>
      modules[r]!.slice(0, 8)
        .map((m) => (m ? '#' : '.'))
        .join('');
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(row), [
      '#######.',
      '#.....#.',
      '#.###.#.',
      '#.###.#.',
      '#.###.#.',
      '#.....#.',
      '#######.',
      '........',
    ]);
  });

  it('is deterministic and depends on the text', () => {
    assert.deepEqual(qrMatrix(URL).modules, qrMatrix(URL).modules);
    assert.notDeepEqual(qrMatrix(`${URL}x`).modules, qrMatrix(URL).modules);
  });

  it('describes the dark modules as one SVG path of row runs', () => {
    const { path, modules } = qrMatrix(URL);
    assert.ok(path.startsWith('M'));
    const runs = path.match(/M/g)?.length ?? 0;
    const dark = modules.flat().filter(Boolean).length;
    assert.ok(runs > 0);
    assert.ok(runs < dark);
  });
});
