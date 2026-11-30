// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Overlay } from '../entrypoints/content/overlay';
import { ROOM_MEMORY_KEY } from './room-language-memory';

type Listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;
const listeners = new Set<Listener>();
const get = vi.fn((_key: string) => Promise.resolve({}));
vi.stubGlobal('chrome', {
  runtime: { sendMessage: () => Promise.resolve() },
  storage: {
    local: { get, set: () => Promise.resolve() },
    onChanged: {
      addListener: (listener: Listener) => listeners.add(listener),
      removeListener: (listener: Listener) => listeners.delete(listener),
    },
  },
});

const goTo = (url: string) =>
  (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(url);

const roomReads = () => get.mock.calls.filter(([key]) => key === ROOM_MEMORY_KEY).length;

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('the overlay following its room', () => {
  it('stops looking at the page address once destroyed', async () => {
    vi.useFakeTimers();
    goTo('https://meet.google.com/abc-defg-hij');
    const overlay = new Overlay();
    // The room is read on mounting, and again whenever the poll sees a new one.
    await vi.advanceTimersByTimeAsync(0);
    expect(roomReads()).toBeGreaterThan(0);

    goTo('https://meet.google.com/klm-nopq-rst');
    await vi.advanceTimersByTimeAsync(2000);
    const whileMounted = roomReads();
    expect(whileMounted).toBeGreaterThan(1);

    overlay.destroy();
    expect(listeners.size).toBe(0);
    goTo('https://meet.google.com/uvw-xyza-bcd');
    await vi.advanceTimersByTimeAsync(5000);

    expect(roomReads()).toBe(whileMounted);
    expect(vi.getTimerCount()).toBe(0);
  });
});
