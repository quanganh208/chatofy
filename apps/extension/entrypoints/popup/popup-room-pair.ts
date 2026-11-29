import type { SessionLanguagePair } from '@chatofy/types';
import { roomKeyOf } from '../../src/room-language-memory';

/**
 * The popup's half of the room-memory rule: what Start carries, and how a pick
 * reaches the memory. Apart from the hook so both can be tested without React.
 */

/**
 * The pair Start sends for the page at `url`, or undefined to let the worker
 * choose — the room's memory, else the account's pair.
 *
 * `callPair` is a pick made here or the room's memory once its read landed;
 * either is the call's, and is sent. Without one, on a page that names a room,
 * nothing is sent: the account's pair sent explicitly would read as a choice,
 * and a Start clicked before the room's memory arrived would run over it. A
 * page that names no room has no memory to lose, so the pair it shows — the
 * account's, possibly just changed here — goes with the Start.
 */
export function startPairToSend(
  url: string,
  callPair: SessionLanguagePair | undefined,
  accountPair: SessionLanguagePair | undefined,
): SessionLanguagePair | undefined {
  if (callPair) return callPair;
  return roomKeyOf(url) === undefined ? accountPair : undefined;
}

/**
 * Remember a pick for the room `url` is in, through the worker, which holds
 * the one queue every write goes through. Resolves whether the page named a
 * room; rejects when the worker could not write it, or did not answer.
 */
export async function rememberRoomPairThroughWorker(
  url: string,
  languagePair: SessionLanguagePair,
): Promise<boolean> {
  const answer: unknown = await chrome.runtime.sendMessage({
    to: 'worker',
    type: 'roomPair',
    url,
    languagePair,
  });
  if (typeof answer === 'object' && answer !== null && 'remembered' in answer) {
    return answer.remembered === true;
  }
  throw new Error('the worker did not remember the languages for this call');
}
