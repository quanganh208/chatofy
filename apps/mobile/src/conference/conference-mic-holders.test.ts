import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MicLock } from '../translate/mic-lock.ts';
import { ConferenceMicHolders } from './conference-mic-holders.ts';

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
