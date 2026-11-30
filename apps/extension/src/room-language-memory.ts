import { sessionLanguagePairSchema, type SessionLanguagePair } from '@chatofy/types';

/**
 * The language pair last picked for each call room, on THIS machine.
 *
 * A weekly call with the same people is usually in the same languages, and the
 * account holds one pair for every call. So the extension remembers, per room,
 * the pair picked there, and the popup and the panel open that room on it.
 *
 * How it sits beside the account's pair: the room's memory wins in its own room
 * and nowhere else. A capture there runs on the room's pair, carried with the
 * start (`call-language-pair.ts`), and the account's pair is not written — it
 * stays the default a room with no memory opens on, edited from Settings and
 * Welcome. Only a pick made on the room's page is remembered: in the popup, in
 * the panel, or by the mismatch hint's Switch. Starting is not a pick, so a
 * room started on the account's pair keeps following it, and a later change in
 * Settings reaches it. Nothing here is sent to the server: room keys are
 * meeting codes and call ids, and they stay in `chrome.storage.local`.
 *
 * Bounded twice: an entry older than {@link ROOM_MEMORY_MAX_AGE_MS} is ignored
 * and dropped on the next write, and past {@link ROOM_MEMORY_MAX_ROOMS} the rooms
 * used longest ago go first.
 */

export const ROOM_MEMORY_KEY = 'chatofy.roomLanguages';
export const ROOM_MEMORY_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
export const ROOM_MEMORY_MAX_ROOMS = 200;

export interface RememberedRoom {
  pair: SessionLanguagePair;
  /** When the pair was last used or chosen here, in epoch milliseconds. */
  at: number;
}

export type RoomMemory = Record<string, RememberedRoom>;

/** Google Meet's room code: `abc-defg-hij`. */
const MEET_CODE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
/** A Zoom meeting id: nine to eleven digits. */
const ZOOM_ID = /^\d{9,11}$/;

function hostIs(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** Path segments, decoded, with empty ones dropped. A bad escape keeps the raw segment. */
function segmentsOf(path: string): string[] {
  return path
    .split('/')
    .filter(Boolean)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });
}

/**
 * The room a call URL is in, as a stable key — or undefined for a URL that names
 * no room (a lobby, a home page, a non-call tab).
 *
 * - Google Meet: the code, `meet:abc-defg-hij`. The query (`authuser`, `pli`)
 *   differs between joins of the same room and is ignored.
 * - Zoom web: the meeting id, `zoom:<id>`, from `/wc/<id>/join` or
 *   `/wc/join/<id>`, on any `*.zoom.us` host — Zoom moves an account between
 *   numbered hosts, and the meeting is the same.
 * - Microsoft Teams: the thread of `/l/meetup-join/<thread>/…` (also when the
 *   new client carries it in the hash), or the id of `teams.live.com/meet/<id>`.
 * - Facebook and Messenger calls: the room or thread after `/groupcall/`. The
 *   `call_id` in the query is per call and is ignored.
 */
export function roomKeyOf(url: string | undefined): string | undefined {
  if (!url) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== 'https:') return undefined;
  const host = parsed.hostname.toLowerCase();
  const path = segmentsOf(parsed.pathname);

  if (host === 'meet.google.com') {
    const code = path[0]?.toLowerCase();
    return code && MEET_CODE.test(code) ? `meet:${code}` : undefined;
  }

  if (hostIs(host, 'zoom.us')) {
    if (path[0] !== 'wc') return undefined;
    const id = [path[1], path[2]].find((segment) => segment !== undefined && ZOOM_ID.test(segment));
    return id ? `zoom:${id}` : undefined;
  }

  if (hostIs(host, 'teams.microsoft.com') || hostIs(host, 'teams.live.com')) {
    if (hostIs(host, 'teams.live.com') && path[0] === 'meet' && path[1]) {
      return `teams:${path[1]}`;
    }
    // The new client routes in the hash: `/v2/#/l/meetup-join/…`.
    const routed = [...path, ...segmentsOf(parsed.hash.replace(/^#/, '').split('?')[0] ?? '')];
    const at = routed.indexOf('meetup-join');
    const thread = at >= 0 ? routed[at + 1] : undefined;
    return thread ? `teams:${thread}` : undefined;
  }

  if (hostIs(host, 'facebook.com') || hostIs(host, 'messenger.com')) {
    const at = path.indexOf('groupcall');
    const room = at >= 0 ? path[at + 1] : undefined;
    return room ? `facebook:${room}` : undefined;
  }

  return undefined;
}

/** Stored memory read without trusting it: entries that do not parse are dropped one by one. */
export function parseRoomMemory(raw: unknown): RoomMemory {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const memory: RoomMemory = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== 'object' || value === null) continue;
    const entry = value as Record<string, unknown>;
    const pair = sessionLanguagePairSchema.safeParse(entry.pair);
    if (!pair.success || typeof entry.at !== 'number' || !Number.isFinite(entry.at)) continue;
    memory[key] = { pair: pair.data, at: entry.at };
  }
  return memory;
}

const isFresh = (entry: RememberedRoom, now: number) => now - entry.at <= ROOM_MEMORY_MAX_AGE_MS;

/** The room's pair, unless it has none or it expired. */
export function rememberedPairIn(
  memory: RoomMemory,
  key: string,
  now: number,
): SessionLanguagePair | undefined {
  const entry = Object.hasOwn(memory, key) ? memory[key] : undefined;
  return entry && isFresh(entry, now) ? entry.pair : undefined;
}

/**
 * `memory` with `key` set to `pair` at `now`, expired entries dropped, and the
 * rooms used longest ago evicted down to the cap. Pure: `memory` is not mutated.
 */
export function withRememberedPair(
  memory: RoomMemory,
  key: string,
  pair: SessionLanguagePair,
  now: number,
): RoomMemory {
  const entries = Object.entries({ ...memory, [key]: { pair, at: now } })
    .filter(([, entry]) => isFresh(entry, now))
    .sort(([, a], [, b]) => b.at - a.at)
    .slice(0, ROOM_MEMORY_MAX_ROOMS);
  return Object.fromEntries(entries);
}

async function readMemory(): Promise<RoomMemory> {
  const stored = await chrome.storage.local.get(ROOM_MEMORY_KEY);
  return parseRoomMemory(stored[ROOM_MEMORY_KEY]);
}

/**
 * The pair remembered for the room `url` is in, or undefined when there is no
 * room, no memory, or the memory expired. A failed read is "no memory": the
 * account's pair is a fine answer, a popup that never renders is not.
 */
export async function readRoomPair(
  url: string | undefined,
  now: number = Date.now(),
): Promise<SessionLanguagePair | undefined> {
  const key = roomKeyOf(url);
  if (key === undefined) return undefined;
  try {
    return rememberedPairIn(await readMemory(), key, now);
  } catch (error) {
    console.warn('[chatofy] could not read the remembered room languages', error);
    return undefined;
  }
}

/**
 * Writes, one at a time. `rememberRoomPair` reads the whole memory and writes it
 * back, so two writes that overlap — two rooms picked in two tabs at once —
 * would each store a memory without the other's room. Chained here, each reads
 * what the one before it wrote. A chain covers one context only, which is why
 * the worker is the only context that writes: the popup asks it to
 * (`roomPair`), and the panel's picks already go through it (`callPair`).
 */
let writes: Promise<unknown> = Promise.resolve();

/**
 * Remember `pair` for the room `url` is in. Answers whether anything was
 * written: false for a URL that names no room. Rejects when storage refuses the
 * write, so a caller that cares can say so. Called from the worker only.
 */
export function rememberRoomPair(
  url: string | undefined,
  pair: SessionLanguagePair,
  now: number = Date.now(),
): Promise<boolean> {
  const key = roomKeyOf(url);
  if (key === undefined) return Promise.resolve(false);
  const parsed = sessionLanguagePairSchema.safeParse(pair);
  if (!parsed.success) return Promise.resolve(false);
  const write = writes.then(async () => {
    const next = withRememberedPair(await readMemory(), key, parsed.data, now);
    await chrome.storage.local.set({ [ROOM_MEMORY_KEY]: next });
    return true;
  });
  // A failed write is its caller's to report; the next one still runs.
  writes = write.catch(() => undefined);
  return write;
}

/** Following the room of a page whose URL can change under it. */
export interface RoomPairFollower {
  /**
   * Look at the page's URL again. A move into another room — a single-page app
   * navigating without a reload — drops the old room's pair at once and reads
   * the new one's; still in the same room, nothing is read.
   */
  refresh: () => void;
  stop: () => void;
}

/**
 * Calls back with the pair remembered for the room the page is in — now, again
 * whenever any context writes the memory, and whenever `refresh` finds the page
 * in another room. Undefined is "no memory", or a page that names no room. The
 * room is read off `currentUrl()` every time, never kept from the first look:
 * Meet moves from its landing page into a call without reloading, and a panel
 * mounted on the landing page must show that call's pair, not the account's.
 */
export function followRoomPair(
  currentUrl: () => string | undefined,
  listener: (pair: SessionLanguagePair | undefined) => void,
): RoomPairFollower {
  let stopped = false;
  let key = roomKeyOf(currentUrl());
  /** Bumped per read, so a slow read for a room already left is not heard. */
  let generation = 0;
  const read = () => {
    const url = currentUrl();
    const asked = ++generation;
    if (roomKeyOf(url) === undefined) {
      listener(undefined);
      return;
    }
    void readRoomPair(url).then((pair) => {
      if (!stopped && asked === generation) listener(pair);
    });
  };
  const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (!stopped && area === 'local' && ROOM_MEMORY_KEY in changes) read();
  };
  chrome.storage.onChanged.addListener(onChanged);
  read();
  return {
    refresh: () => {
      if (stopped) return;
      const next = roomKeyOf(currentUrl());
      if (next === key) return;
      key = next;
      // The room left behind's pair is not this one's, even while the read runs.
      if (next !== undefined) listener(undefined);
      read();
    },
    stop: () => {
      stopped = true;
      chrome.storage.onChanged.removeListener(onChanged);
    },
  };
}
