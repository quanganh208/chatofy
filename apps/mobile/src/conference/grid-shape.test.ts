import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gridShape, rowsOf } from './grid-shape.ts';

describe('gridShape', () => {
  it('fills the screen with one, stacks two, and tiles up to six', () => {
    assert.deepEqual(gridShape(1), { columns: 1, rows: 1, scrolls: false });
    assert.deepEqual(gridShape(2), { columns: 1, rows: 2, scrolls: false });
    assert.deepEqual(gridShape(3), { columns: 2, rows: 2, scrolls: false });
    assert.deepEqual(gridShape(4), { columns: 2, rows: 2, scrolls: false });
    assert.deepEqual(gridShape(6), { columns: 2, rows: 3, scrolls: false });
  });

  it('scrolls two columns past six', () => {
    assert.deepEqual(gridShape(7), { columns: 2, rows: 4, scrolls: true });
  });

  it('treats an empty call as one tile', () => {
    assert.deepEqual(gridShape(0), gridShape(1));
  });
});

describe('rowsOf', () => {
  it('splits into rows, the last one short', () => {
    assert.deepEqual(rowsOf([1, 2, 3], 2), [[1, 2], [3]]);
  });
});
