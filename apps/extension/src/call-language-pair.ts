import {
  representablePair,
  sessionLanguagePairSchema,
  type SessionLanguagePair,
} from '@chatofy/types';

/**
 * Which pair ONE call runs on, kept apart from the account's.
 *
 * The account holds one pair for the extension, and it is the default: what a
 * room with no memory opens on. A room this machine remembers runs on its own
 * pair, and a change made for a call — in the popup, in the panel, or by taking
 * the panel's language-mismatch hint — is that room's, not the account's. So a
 * capture carries its own pair (`CaptureSettings.languagePair`, read through
 * `loadSettings(callPair)`), and the account is written only from the surfaces
 * that edit the default: Settings and Welcome.
 *
 * The worker's half of that rule, as functions over injected effects so it can
 * be tested without Chrome.
 */

/** A pair from a message, checked against the registry and made representable. */
export function parseCallPair(raw: unknown): SessionLanguagePair | undefined {
  const parsed = sessionLanguagePairSchema.safeParse(raw);
  return parsed.success ? representablePair(parsed.data) : undefined;
}

/**
 * The pair a capture starting now runs on: the one the starting surface chose,
 * else the room's remembered one, else undefined — the account's, which
 * `loadSettings()` reads. The room is not looked up when a choice was sent.
 */
export async function startPairOf(
  requested: unknown,
  roomPair: () => Promise<SessionLanguagePair | undefined>,
): Promise<SessionLanguagePair | undefined> {
  const chosen = parseCallPair(requested);
  if (chosen) return chosen;
  return roomPair();
}

export interface CallPairChangeDeps {
  /** Remember the pair for the room `url` is in; false when the URL names no room. */
  remember: (url: string | undefined, pair: SessionLanguagePair) => Promise<boolean>;
  /** Write the pair to the account: the only place a page with no room can keep it. */
  recordAccountPair: (pair: SessionLanguagePair) => Promise<void>;
  /** The tab being captured right now, or null when nothing is. */
  capturedTabId: () => number | null;
  /** Reopen the running capture on this pair. */
  reopen: (tabId: number, pair: SessionLanguagePair) => Promise<void>;
}

/**
 * A pair chosen for the call in `tab`: remembered for its room, and applied to
 * its capture when that tab is the one being captured. Answers the pair as
 * applied, or undefined for one that does not parse, which changes nothing.
 *
 * A room memory that cannot be written costs only the memory: the change still
 * reaches a running capture.
 */
export async function changeCallPair(
  tab: { id?: number; url?: string },
  raw: unknown,
  deps: CallPairChangeDeps,
): Promise<SessionLanguagePair | undefined> {
  const pair = parseCallPair(raw);
  if (!pair) return undefined;
  const remembered = await deps.remember(tab.url, pair).catch((error: unknown) => {
    console.warn('[chatofy] could not remember the languages for this call', error);
    // Written nowhere is the honest outcome of a failed write: falling back to
    // the account here would move every other room's default.
    return true;
  });
  if (!remembered) await deps.recordAccountPair(pair);
  const captured = deps.capturedTabId();
  if (tab.id !== undefined && captured === tab.id) await deps.reopen(tab.id, pair);
  return pair;
}
