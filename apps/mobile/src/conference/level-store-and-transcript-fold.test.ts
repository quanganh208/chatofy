import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLevelStore } from './level-store.ts';
import { foldTranscript, type OpenEntries, type TranscriptEntry } from './transcript-fold.ts';

describe('createLevelStore', () => {
  it('notifies subscribers on a change only, and stops after unsubscribe', () => {
    const store = createLevelStore();
    let calls = 0;
    const off = store.subscribe(() => (calls += 1));
    store.set(0.5);
    store.set(0.5);
    assert.equal(store.get(), 0.5);
    assert.equal(calls, 1);
    off();
    store.set(0.2);
    assert.equal(calls, 1);
    assert.equal(store.get(), 0.2);
  });
});

type Peer = {
  displayName: string;
  subtitle: string | undefined;
  subtitleTurnId: string | undefined;
};

function fold(
  peers: Record<string, Peer>,
  prev: TranscriptEntry[],
  open: OpenEntries,
  seq: { n: number },
) {
  return foldTranscript(new Map(Object.entries(peers)), prev, open, seq);
}

describe('foldTranscript', () => {
  it('updates one line per turn in place, and starts a new line for a new turn', () => {
    const open: OpenEntries = new Map();
    const seq = { n: 0 };
    let r = fold(
      { a: { displayName: 'An', subtitle: 'Hel', subtitleTurnId: 't1' } },
      [],
      open,
      seq,
    );
    assert.equal(r.changed, true);
    r = fold(
      { a: { displayName: 'An', subtitle: 'Hello', subtitleTurnId: 't1' } },
      r.entries,
      open,
      seq,
    );
    assert.deepEqual(r.entries, [{ id: 'a:0', speaker: 'An', text: 'Hello' }]);
    r = fold(
      { a: { displayName: 'An', subtitle: 'Bye', subtitleTurnId: 't2' } },
      r.entries,
      open,
      seq,
    );
    assert.deepEqual(
      r.entries.map((e) => e.text),
      ['Hello', 'Bye'],
    );
  });

  it('a cleared caption closes the line, so the same turn id later starts a fresh one', () => {
    const open: OpenEntries = new Map();
    const seq = { n: 0 };
    let r = fold({ a: { displayName: 'An', subtitle: 'One', subtitleTurnId: 't' } }, [], open, seq);
    r = fold(
      { a: { displayName: 'An', subtitle: undefined, subtitleTurnId: undefined } },
      r.entries,
      open,
      seq,
    );
    assert.equal(r.changed, false);
    r = fold(
      { a: { displayName: 'An', subtitle: 'Two', subtitleTurnId: 't' } },
      r.entries,
      open,
      seq,
    );
    assert.equal(r.entries.length, 2);
  });

  it('reports no change, and keeps the same array, when nothing moved', () => {
    const open: OpenEntries = new Map();
    const seq = { n: 0 };
    const first = fold(
      { a: { displayName: 'An', subtitle: 'Hi', subtitleTurnId: 't' } },
      [],
      open,
      seq,
    );
    const again = fold(
      { a: { displayName: 'An', subtitle: 'Hi', subtitleTurnId: 't' } },
      first.entries,
      open,
      seq,
    );
    assert.equal(again.changed, false);
    assert.equal(again.entries, first.entries);
  });
});
