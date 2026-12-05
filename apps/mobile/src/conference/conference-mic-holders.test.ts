import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MicLock } from '../translate/mic-lock.ts';
import { ConferenceMicHolders, releaseHeldCapture } from './conference-mic-holders.ts';

describe('ConferenceMicHolders', () => {
  it('takes the lock with the first holder and gives it back with the last', () => {
    const lock = new MicLock();
    const mic = new ConferenceMicHolders(lock);
    assert.equal(mic.acquire('call-1'), true);
    assert.equal(lock.heldBy(), 'conference');
    assert.equal(mic.acquire('pre-join-2'), true);
    assert.equal(mic.release('call-1'), false, 'the meter still holds it');
    assert.equal(lock.heldBy(), 'conference');
    assert.equal(mic.release('pre-join-2'), true);
    assert.equal(lock.heldBy(), null);
  });

  it("a draining call's late release does not free the next meter's or call's hold", () => {
    const lock = new MicLock();
    const mic = new ConferenceMicHolders(lock);
    mic.acquire('call-1');
    mic.acquire('pre-join-2'); // the lobby bounced back into the room while call-1 drains
    mic.release('pre-join-2'); // Join pressed
    mic.acquire('call-3');
    assert.equal(mic.release('call-1'), false, 'the drain ends after the new call started');
    assert.equal(lock.heldBy(), 'conference');
    assert.equal(lock.acquire('translate'), false);
  });

  it('refuses every meetings holder while the translate tab holds the microphone', () => {
    const lock = new MicLock();
    const mic = new ConferenceMicHolders(lock);
    assert.equal(lock.acquire('translate'), true);
    assert.equal(mic.acquire('pre-join-1'), false);
    assert.equal(mic.release('pre-join-1'), false, 'never held, nothing to give back');
    assert.equal(lock.heldBy(), 'translate');
  });

  it('a second teardown with no capture keeps the hold, so the drain gives the session back', async () => {
    const lock = new MicLock();
    const mic = new ConferenceMicHolders(lock);
    const calls: string[] = [];
    const capture = {
      stop: async () => void calls.push('stop'),
      releaseSession: async () => void calls.push('releaseSession'),
    };
    mic.acquire('call-1');
    // Leave handed the capture to a draining leg; the unmount then tears down with none.
    assert.equal(releaseHeldCapture(null, 'call-1', mic), null);
    assert.equal(lock.heldBy(), 'conference', 'the drain still records');
    assert.equal(lock.acquire('translate'), false);
    // The drain ends: last holder, so the session goes back.
    await releaseHeldCapture(capture, 'call-1', mic);
    assert.deepEqual(calls, ['releaseSession']);
    assert.equal(lock.heldBy(), null);
  });

  it('a holder that is not the last only stops its own recorder', async () => {
    const lock = new MicLock();
    const mic = new ConferenceMicHolders(lock);
    const calls: string[] = [];
    const capture = {
      stop: async () => void calls.push('stop'),
      releaseSession: async () => void calls.push('releaseSession'),
    };
    mic.acquire('pre-join-1');
    mic.acquire('call-2');
    await releaseHeldCapture(capture, 'pre-join-1', mic);
    assert.deepEqual(calls, ['stop']);
    assert.equal(lock.heldBy(), 'conference');
  });

  it('acquiring twice is one hold, and releasing twice is a no-op', () => {
    const lock = new MicLock();
    const mic = new ConferenceMicHolders(lock);
    mic.acquire('call-1');
    mic.acquire('call-1');
    assert.equal(mic.release('call-1'), true);
    assert.equal(mic.release('call-1'), false);
    assert.equal(lock.heldBy(), null);
  });
});
