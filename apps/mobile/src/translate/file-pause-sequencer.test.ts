import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FilePauseSequencer, type PausableFile } from './file-pause-sequencer.ts';

/** A recorder whose calls settle only when the test lets them, and whose flag lags. */
function slowFile() {
  const calls: string[] = [];
  const pending: (() => void)[] = [];
  const file: PausableFile = {
    pause: () =>
      new Promise<void>((resolve) => {
        calls.push('pause');
        pending.push(resolve);
      }),
    resume: () =>
      new Promise<void>((resolve) => {
        calls.push('resume');
        pending.push(resolve);
      }),
  };
  // Lets each queued call settle in turn, giving the chain a tick to issue the next.
  const settleAll = async () => {
    for (let tick = 0; tick < 20; tick += 1) {
      pending.shift()?.();
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  return { file, calls, settleAll };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

describe('FilePauseSequencer', () => {
  it('resumes a file whose pause was still settling when Resume was pressed', async () => {
    const { file, calls, settleAll } = slowFile();
    const sequencer = new FilePauseSequencer(
      () => file,
      () => {},
    );
    const paused = sequencer.request(true);
    await tick();
    // The native pause is in flight; Resume arrives before it settles.
    assert.deepEqual(calls, ['pause']);
    const resumed = sequencer.request(false);
    await settleAll();
    await Promise.all([paused, resumed]);
    assert.deepEqual(calls, ['pause', 'resume']);
  });

  it('never overlaps native calls and ends on the latest request', async () => {
    const { file, calls, settleAll } = slowFile();
    const sequencer = new FilePauseSequencer(
      () => file,
      () => {},
    );
    const first = sequencer.request(true);
    await tick();
    const second = sequencer.request(false);
    const third = sequencer.request(true);
    // Nothing more is issued while the pause is still settling.
    assert.deepEqual(calls, ['pause']);
    await settleAll();
    await Promise.all([first, second, third]);
    // The latest request is "paused", already applied: no resume, no second pause.
    assert.deepEqual(calls, ['pause']);
  });

  it('collapses requests made before anything ran into the latest one', async () => {
    const { file, calls, settleAll } = slowFile();
    const sequencer = new FilePauseSequencer(
      () => file,
      () => {},
    );
    const runs = [sequencer.request(true), sequencer.request(false)];
    await settleAll();
    await Promise.all(runs);
    assert.deepEqual(calls, []);
  });

  it('skips a request that changes nothing', async () => {
    const { file, calls, settleAll } = slowFile();
    const sequencer = new FilePauseSequencer(
      () => file,
      () => {},
    );
    const runs = [sequencer.request(false), sequencer.request(false)];
    await settleAll();
    await Promise.all(runs);
    assert.deepEqual(calls, []);
  });

  it('does nothing without a file, and treats a new run’s recorder as running', async () => {
    let current: PausableFile | null = null;
    const first = slowFile();
    const second = slowFile();
    const sequencer = new FilePauseSequencer(
      () => current,
      () => {},
    );
    await sequencer.request(true);
    current = first.file;
    const paused = sequencer.request(true);
    await first.settleAll();
    await paused;
    current = second.file;
    const resumed = sequencer.request(false);
    await second.settleAll();
    await resumed;
    assert.deepEqual(first.calls, ['pause']);
    assert.deepEqual(second.calls, []);
  });

  it('reports a refused call and keeps serving later requests', async () => {
    const logs: string[] = [];
    let fail = true;
    const calls: string[] = [];
    const file: PausableFile = {
      pause: async () => {
        calls.push('pause');
        if (fail) throw new Error('busy');
      },
      resume: async () => {
        calls.push('resume');
      },
    };
    const sequencer = new FilePauseSequencer(
      () => file,
      (message) => logs.push(message),
    );
    await sequencer.request(true);
    fail = false;
    await sequencer.request(true);
    await sequencer.request(false);
    assert.deepEqual(calls, ['pause', 'pause', 'resume']);
    assert.equal(logs.length, 1);
  });
});
