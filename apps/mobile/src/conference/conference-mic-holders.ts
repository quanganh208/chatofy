/**
 * Who on the meetings side holds the microphone: the pre-join meter and each call,
 * every one under its own id, behind the app's one `conference` owner of the mic lock.
 *
 * The lock knows owners, not holders, so a second meetings holder "acquiring" it
 * would piggyback on the first, and the first's late release — a left call draining
 * its last sentence for up to a few seconds — would free it from under the second.
 * Here the lock is taken by the first holder and given back by the last, so a
 * draining call, the next room's meter and the next call each let go of only their
 * own hold. `release` says whether it was the last, which is when the platform audio
 * session may be given back too (otherwise just stop that holder's recorder).
 *
 * Pure apart from the lock it is given, so it runs under `node --test`.
 */
import { micLock, type MicLock } from '../translate/mic-lock.ts';

export class ConferenceMicHolders {
  private readonly holders = new Set<string>();
  private readonly lock: Pick<MicLock, 'acquire' | 'release'>;

  constructor(lock: Pick<MicLock, 'acquire' | 'release'>) {
    this.lock = lock;
  }

  /** True when `holder` now holds the microphone; false while the translate tab has it. */
  acquire(holder: string): boolean {
    if (this.holders.has(holder)) return true;
    if (this.holders.size === 0 && !this.lock.acquire('conference')) return false;
    this.holders.add(holder);
    return true;
  }

  /** Drops `holder`'s hold; true when it was the last, and the lock went back with it. */
  release(holder: string): boolean {
    if (!this.holders.delete(holder)) return false;
    if (this.holders.size > 0) return false;
    this.lock.release('conference');
    return true;
  }
}

/** What a holder records with: stop the recorder, or stop it and give the session back. */
export interface HeldCapture {
  stop: () => Promise<void>;
  releaseSession: () => Promise<void>;
}

/**
 * Lets go of `holder`'s hold together with the capture it recorded with: the session
 * goes back only when it was the last meetings holder, otherwise just its recorder stops.
 *
 * A hold is only ever taken with a capture in hand, so a teardown without one is not
 * that holder's release: a call torn down twice (leave, then unmount) hands its capture
 * to a draining leg the first time and has none the second, and dropping the hold then
 * would make the drain's own release find it gone and never give the session back.
 * Returns null when there was nothing to release.
 */
export function releaseHeldCapture(
  capture: HeldCapture | null,
  holder: string,
  mic: Pick<ConferenceMicHolders, 'release'>,
): Promise<void> | null {
  if (!capture) return null;
  return mic.release(holder) ? capture.releaseSession() : capture.stop();
}

/** The app's one. */
export const conferenceMic = new ConferenceMicHolders(micLock);

let nextHolder = 0;

/** A fresh holder id for one call or one pre-join meter. */
export function newConferenceMicHolder(kind: 'call' | 'pre-join'): string {
  nextHolder += 1;
  return `${kind}-${nextHolder}`;
}
