import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  rememberRoomPairThroughWorker,
  startPairToSend,
} from '../entrypoints/popup/popup-room-pair';

const ROOM = 'https://meet.google.com/abc-defg-hij';
const NO_ROOM = 'https://us02web.zoom.us/wc/join';
const ACCOUNT = { source: 'en', target: 'vi' } as const;
const PICKED = { source: 'zh', target: 'vi' } as const;

describe('startPairToSend', () => {
  it('sends a pick, or the room’s memory once it was read', () => {
    expect(startPairToSend(ROOM, PICKED, ACCOUNT)).toEqual(PICKED);
    expect(startPairToSend(NO_ROOM, PICKED, ACCOUNT)).toEqual(PICKED);
  });

  // A Start clicked before the room's memory arrived must not run over it.
  it('sends nothing on a room with no pick, so the worker reads the room', () => {
    expect(startPairToSend(ROOM, undefined, ACCOUNT)).toBeUndefined();
  });

  it('sends the account’s pair where there is no room to look up', () => {
    expect(startPairToSend(NO_ROOM, undefined, ACCOUNT)).toEqual(ACCOUNT);
    expect(startPairToSend('', undefined, undefined)).toBeUndefined();
  });
});

describe('rememberRoomPairThroughWorker', () => {
  afterEach(() => vi.unstubAllGlobals());
  const worker = (answer: unknown) => {
    const sendMessage = vi.fn(() => Promise.resolve(answer));
    vi.stubGlobal('chrome', { runtime: { sendMessage } });
    return sendMessage;
  };

  it('asks the worker and answers whether the page named a room', async () => {
    const sendMessage = worker({ remembered: true });
    expect(await rememberRoomPairThroughWorker(ROOM, PICKED)).toBe(true);
    expect(sendMessage).toHaveBeenCalledWith({
      to: 'worker',
      type: 'roomPair',
      url: ROOM,
      languagePair: PICKED,
    });
    worker({ remembered: false });
    expect(await rememberRoomPairThroughWorker(NO_ROOM, PICKED)).toBe(false);
  });

  it('rejects when the write failed or nobody answered', async () => {
    worker(null);
    await expect(rememberRoomPairThroughWorker(ROOM, PICKED)).rejects.toThrow();
    worker(undefined);
    await expect(rememberRoomPairThroughWorker(ROOM, PICKED)).rejects.toThrow();
  });
});
