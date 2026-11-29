import { beforeEach, describe, expect, it } from 'vitest';
import type { SessionLanguagePair } from '@chatofy/types';
import {
  ROOM_MEMORY_KEY,
  ROOM_MEMORY_MAX_AGE_MS,
  ROOM_MEMORY_MAX_ROOMS,
  followRoomPair,
  parseRoomMemory,
  readRoomPair,
  rememberRoomPair,
  rememberedPairIn,
  roomKeyOf,
  withRememberedPair,
  type RoomMemory,
} from './room-language-memory';

const ZH_TO_VI: SessionLanguagePair = { source: 'zh', target: 'vi' };
const EN_TO_VI: SessionLanguagePair = { source: 'en', target: 'vi' };
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 29);

describe('roomKeyOf', () => {
  it.each([
    ['https://meet.google.com/abc-defg-hij', 'meet:abc-defg-hij'],
    ['https://meet.google.com/ABC-DEFG-HIJ?authuser=1&pli=1', 'meet:abc-defg-hij'],
    ['https://meet.google.com/abc-defg-hij/', 'meet:abc-defg-hij'],
  ])('keys a Google Meet room by its code: %s', (url, key) => {
    expect(roomKeyOf(url)).toBe(key);
  });

  it.each([
    ['https://us05web.zoom.us/wc/81234567890/join?fromPWA=1', 'zoom:81234567890'],
    ['https://us02web.zoom.us/wc/join/81234567890', 'zoom:81234567890'],
    ['https://app.zoom.us/wc/812345678/start', 'zoom:812345678'],
  ])('keys a Zoom meeting by its id, whatever the host: %s', (url, key) => {
    expect(roomKeyOf(url)).toBe(key);
  });

  it.each([
    [
      'https://teams.microsoft.com/l/meetup-join/19%3ameeting_ABC%40thread.v2/0?context=%7b%7d',
      'teams:19:meeting_ABC@thread.v2',
    ],
    [
      'https://teams.microsoft.com/v2/#/l/meetup-join/19%3ameeting_ABC%40thread.v2/0',
      'teams:19:meeting_ABC@thread.v2',
    ],
    ['https://teams.live.com/meet/9876543210?p=xyz', 'teams:9876543210'],
  ])('keys a Teams meeting by its thread: %s', (url, key) => {
    expect(roomKeyOf(url)).toBe(key);
  });

  it.each([
    [
      'https://www.facebook.com/groupcall/ROOM:1234567/?call_id=1&users_to_ring=2',
      'facebook:ROOM:1234567',
    ],
    ['https://www.facebook.com/groupcall/ROOM:1234567/?call_id=99', 'facebook:ROOM:1234567'],
    ['https://www.messenger.com/groupcall/ROOM:1234567/', 'facebook:ROOM:1234567'],
  ])('keys a Facebook or Messenger call by its room, not its call id: %s', (url, key) => {
    expect(roomKeyOf(url)).toBe(key);
  });

  it.each([
    undefined,
    '',
    'not a url',
    'https://meet.google.com/',
    'https://meet.google.com/landing',
    'http://meet.google.com/abc-defg-hij',
    'https://us05web.zoom.us/wc/home',
    'https://zoom.us/j/81234567890',
    'https://teams.microsoft.com/v2/',
    'https://www.facebook.com/messages/',
    'https://evil.example/meet.google.com/abc-defg-hij',
    'https://meet.google.com.evil.example/abc-defg-hij',
  ])('names no room for %s', (url) => {
    expect(roomKeyOf(url)).toBeUndefined();
  });
});

describe('the stored memory', () => {
  it('drops entries that do not parse, one by one', () => {
    expect(
      parseRoomMemory({
        'meet:abc-defg-hij': { pair: ZH_TO_VI, at: NOW },
        'meet:bad-pair-xxx': { pair: { source: 'xx', target: 'vi' }, at: NOW },
        'meet:no-time-xxx': { pair: ZH_TO_VI },
        'meet:same-lang-x': { pair: { source: 'vi', target: 'vi' }, at: NOW },
        'meet:not-object': 'en',
      }),
    ).toEqual({ 'meet:abc-defg-hij': { pair: ZH_TO_VI, at: NOW } });
    expect(parseRoomMemory(null)).toEqual({});
    expect(parseRoomMemory([1, 2])).toEqual({});
  });

  it('forgets a room after 90 days', () => {
    const memory: RoomMemory = { room: { pair: ZH_TO_VI, at: NOW } };
    expect(rememberedPairIn(memory, 'room', NOW + 89 * DAY)).toEqual(ZH_TO_VI);
    expect(rememberedPairIn(memory, 'room', NOW + ROOM_MEMORY_MAX_AGE_MS + 1)).toBeUndefined();
    expect(rememberedPairIn(memory, 'other', NOW)).toBeUndefined();
    expect(rememberedPairIn(memory, 'constructor', NOW)).toBeUndefined();
  });

  it('drops expired rooms on a write', () => {
    const memory: RoomMemory = { old: { pair: ZH_TO_VI, at: NOW - 91 * DAY } };
    expect(Object.keys(withRememberedPair(memory, 'new', EN_TO_VI, NOW))).toEqual(['new']);
  });

  it('evicts the rooms used longest ago past the cap', () => {
    let memory: RoomMemory = {};
    for (let i = 0; i < ROOM_MEMORY_MAX_ROOMS; i += 1) {
      memory = withRememberedPair(memory, `room-${i}`, EN_TO_VI, NOW + i);
    }
    // Used again: no longer the oldest.
    memory = withRememberedPair(memory, 'room-0', ZH_TO_VI, NOW + 1000);
    memory = withRememberedPair(memory, 'room-new', ZH_TO_VI, NOW + 1001);
    expect(Object.keys(memory)).toHaveLength(ROOM_MEMORY_MAX_ROOMS);
    expect(memory['room-1']).toBeUndefined();
    expect(memory['room-0']).toEqual({ pair: ZH_TO_VI, at: NOW + 1000 });
    expect(memory['room-new']).toBeDefined();
  });

  it('does not mutate what it is given', () => {
    const memory: RoomMemory = { room: { pair: EN_TO_VI, at: NOW } };
    withRememberedPair(memory, 'room', ZH_TO_VI, NOW + 1);
    expect(memory).toEqual({ room: { pair: EN_TO_VI, at: NOW } });
  });
});

describe('reading and remembering for a URL', () => {
  const store = new Map<string, unknown>();
  let failReads = false;
  type Listener = (changes: Record<string, unknown>, area: string) => void;
  const listeners = new Set<Listener>();

  beforeEach(() => {
    store.clear();
    listeners.clear();
    failReads = false;
    (globalThis as { chrome?: unknown }).chrome = {
      storage: {
        local: {
          get: (key: string) =>
            failReads
              ? Promise.reject(new Error('storage is gone'))
              : Promise.resolve(store.has(key) ? { [key]: store.get(key) } : {}),
          set: (items: Record<string, unknown>) => {
            for (const [key, value] of Object.entries(items)) store.set(key, value);
            for (const listener of listeners) listener(items, 'local');
            return Promise.resolve();
          },
        },
        onChanged: {
          addListener: (listener: Listener) => listeners.add(listener),
          removeListener: (listener: Listener) => listeners.delete(listener),
        },
      },
    };
  });

  const MEET = 'https://meet.google.com/abc-defg-hij';

  it('reads back what was remembered for the same room, under another URL of it', async () => {
    expect(await rememberRoomPair(MEET, ZH_TO_VI, NOW)).toBe(true);
    expect(await readRoomPair(`${MEET}?authuser=2`, NOW + DAY)).toEqual(ZH_TO_VI);
    expect(await readRoomPair('https://meet.google.com/xyz-abcd-efg', NOW)).toBeUndefined();
  });

  it('keeps only this machine’s room keys under one local key', async () => {
    await rememberRoomPair(MEET, ZH_TO_VI, NOW);
    expect([...store.keys()]).toEqual([ROOM_MEMORY_KEY]);
    expect(store.get(ROOM_MEMORY_KEY)).toEqual({
      'meet:abc-defg-hij': { pair: ZH_TO_VI, at: NOW },
    });
  });

  it('writes nothing for a URL that is not a room, or a pair that does not parse', async () => {
    expect(await rememberRoomPair('https://example.com/', ZH_TO_VI, NOW)).toBe(false);
    expect(await rememberRoomPair(MEET, { source: 'vi', target: 'vi' }, NOW)).toBe(false);
    expect(store.size).toBe(0);
  });

  it('a change replaces the room’s memory', async () => {
    await rememberRoomPair(MEET, ZH_TO_VI, NOW);
    await rememberRoomPair(MEET, EN_TO_VI, NOW + 1);
    expect(await readRoomPair(MEET, NOW + 2)).toEqual(EN_TO_VI);
  });

  it('answers no memory when storage cannot be read', async () => {
    failReads = true;
    expect(await readRoomPair(MEET, NOW)).toBeUndefined();
  });

  it('keeps both rooms when two are remembered at once', async () => {
    const OTHER = 'https://meet.google.com/xyz-abcd-efg';
    await Promise.all([
      rememberRoomPair(MEET, ZH_TO_VI, NOW),
      rememberRoomPair(OTHER, EN_TO_VI, NOW),
    ]);
    expect(await readRoomPair(MEET, NOW)).toEqual(ZH_TO_VI);
    expect(await readRoomPair(OTHER, NOW)).toEqual(EN_TO_VI);
  });

  it('runs the next write after one storage refused', async () => {
    failReads = true;
    const refused = rememberRoomPair(MEET, ZH_TO_VI, NOW);
    await expect(refused).rejects.toThrow('storage is gone');
    failReads = false;
    expect(await rememberRoomPair(MEET, EN_TO_VI, NOW)).toBe(true);
    expect(await readRoomPair(MEET, NOW)).toEqual(EN_TO_VI);
  });

  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('follows the room’s memory as other contexts write it, and stops when asked', async () => {
    const heard: (SessionLanguagePair | undefined)[] = [];
    const follower = followRoomPair(
      () => MEET,
      (pair) => heard.push(pair),
    );
    await flush();
    await rememberRoomPair(MEET, ZH_TO_VI);
    await flush();
    expect(heard).toEqual([undefined, ZH_TO_VI]);

    follower.stop();
    await rememberRoomPair(MEET, EN_TO_VI);
    await flush();
    expect(heard).toHaveLength(2);
    expect(listeners.size).toBe(0);
  });

  it('follows the page into a room it moved to without a reload', async () => {
    await rememberRoomPair(MEET, ZH_TO_VI);
    let href = 'https://meet.google.com/landing';
    const heard: (SessionLanguagePair | undefined)[] = [];
    const follower = followRoomPair(
      () => href,
      (pair) => heard.push(pair),
    );
    await flush();
    expect(heard).toEqual([undefined]);

    href = `${MEET}?authuser=0`;
    follower.refresh();
    await flush();
    expect(heard.at(-1)).toEqual(ZH_TO_VI);

    // The same room again reads nothing.
    const before = heard.length;
    href = MEET;
    follower.refresh();
    await flush();
    expect(heard).toHaveLength(before);

    // Into a room with no memory, the last room's pair is dropped at once.
    href = 'https://meet.google.com/xyz-abcd-efg';
    follower.refresh();
    expect(heard.at(-1)).toBeUndefined();
    await flush();
    expect(heard.at(-1)).toBeUndefined();
    follower.stop();
  });

  it('does not hear a slow read for a room the page already left', async () => {
    await rememberRoomPair(MEET, ZH_TO_VI);
    let href = MEET;
    const heard: (SessionLanguagePair | undefined)[] = [];
    const follower = followRoomPair(
      () => href,
      (pair) => heard.push(pair),
    );
    // Left before the first read answered.
    href = 'https://meet.google.com/landing';
    follower.refresh();
    await flush();
    expect(heard).toEqual([undefined]);
    follower.stop();
  });
});
