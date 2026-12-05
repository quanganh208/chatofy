import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSharedTasks } from './shared-task.ts';

/** Work that resolves when told to, and records the signal it was given. */
function controllable() {
  let resolve!: (value: string) => void;
  const calls: AbortSignal[] = [];
  const start = (signal: AbortSignal) => {
    calls.push(signal);
    return new Promise<string>((done, fail) => {
      resolve = done;
      signal.addEventListener('abort', () => fail(new Error('work aborted')));
    });
  };
  return { start, calls, resolve: (value: string) => resolve(value) };
}

const tick = () => new Promise((done) => setTimeout(done, 0));

describe('createSharedTasks', () => {
  it('runs the work once for callers who ask at the same time', async () => {
    const tasks = createSharedTasks<string>();
    const work = controllable();
    const first = tasks.join('a', work.start);
    const second = tasks.join('a', work.start);
    await tick();
    work.resolve('bytes');
    assert.deepEqual(await Promise.all([first, second]), ['bytes', 'bytes']);
    assert.equal(work.calls.length, 1);
    assert.equal(tasks.isRunning('a'), false);
  });

  it('starts afresh once the previous run has finished', async () => {
    const tasks = createSharedTasks<string>();
    const work = controllable();
    const first = tasks.join('a', work.start);
    await tick();
    work.resolve('one');
    await first;
    const second = tasks.join('a', work.start);
    await tick();
    work.resolve('two');
    assert.equal(await second, 'two');
    assert.equal(work.calls.length, 2);
  });

  it('lets one caller leave while another keeps the work running', async () => {
    const tasks = createSharedTasks<string>();
    const work = controllable();
    const leaving = new AbortController();
    const left = tasks.join('a', work.start, leaving.signal);
    const stays = tasks.join('a', work.start);
    await tick();
    leaving.abort();
    await assert.rejects(left, { name: 'AbortError' });
    assert.equal(work.calls[0]?.aborted, false);
    work.resolve('bytes');
    assert.equal(await stays, 'bytes');
  });

  it('aborts the work when every caller has left', async () => {
    const tasks = createSharedTasks<string>();
    const work = controllable();
    const a = new AbortController();
    const b = new AbortController();
    const first = tasks.join('a', work.start, a.signal);
    const second = tasks.join('a', work.start, b.signal);
    await tick();
    a.abort();
    assert.equal(work.calls[0]?.aborted, false);
    b.abort();
    await assert.rejects(first, { name: 'AbortError' });
    await assert.rejects(second, { name: 'AbortError' });
    assert.equal(work.calls[0]?.aborted, true);
  });

  it('starts new work for a caller who joins after everyone left, ignoring the old run', async () => {
    const tasks = createSharedTasks<string>();
    const resolvers: ((value: string) => void)[] = [];
    const calls: AbortSignal[] = [];
    // The old run ignores its abort and settles late, as a fetch still unwinding would.
    const start = (signal: AbortSignal) => {
      calls.push(signal);
      return new Promise<string>((done) => resolvers.push(done));
    };
    const a = new AbortController();
    const b = new AbortController();
    const first = tasks.join('a', start, a.signal);
    const second = tasks.join('a', start, b.signal);
    await tick();
    a.abort();
    b.abort();
    await assert.rejects(first, { name: 'AbortError' });
    await assert.rejects(second, { name: 'AbortError' });
    const third = tasks.join('a', start);
    await tick();
    assert.equal(calls.length, 2);
    assert.equal(calls[0]?.aborted, true);
    assert.equal(calls[1]?.aborted, false);
    resolvers[0]?.('old');
    await tick();
    assert.equal(tasks.isRunning('a'), true);
    resolvers[1]?.('new');
    assert.equal(await third, 'new');
    assert.equal(tasks.isRunning('a'), false);
  });

  it('cancel aborts the work for everyone, a caller without a signal included', async () => {
    const tasks = createSharedTasks<string>();
    const work = controllable();
    const waiting = tasks.join('a', work.start);
    await tick();
    tasks.cancel('a');
    await assert.rejects(waiting, /work aborted/);
    assert.equal(work.calls[0]?.aborted, true);
    assert.equal(tasks.isRunning('a'), false);
  });

  it('refuses a caller whose signal has already aborted, starting nothing', async () => {
    const tasks = createSharedTasks<string>();
    const work = controllable();
    const gone = new AbortController();
    gone.abort();
    await assert.rejects(tasks.join('a', work.start, gone.signal), { name: 'AbortError' });
    await tick();
    assert.equal(work.calls.length, 0);
  });
});
