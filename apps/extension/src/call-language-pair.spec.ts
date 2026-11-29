import { describe, expect, it, vi } from 'vitest';
import type { SessionLanguagePair } from '@chatofy/types';
import {
  changeCallPair,
  parseCallPair,
  startPairOf,
  type CallPairChangeDeps,
} from './call-language-pair';

/**
 * A call's pair is the room's, not the account's: a capture runs on the pair
 * its starting surface chose or the room remembers, and a change made for a
 * call is remembered for that room and applied to that call only.
 */

const ZH_TO_VI: SessionLanguagePair = { source: 'zh', target: 'vi' };
const VI_TO_EN: SessionLanguagePair = { source: 'vi', target: 'en' };
const MEET = 'https://meet.google.com/abc-defg-hij';

describe('the pair a capture starts on', () => {
  it('is the one the starting surface sent, without looking the room up', async () => {
    const room = vi.fn(() => Promise.resolve(ZH_TO_VI));
    expect(await startPairOf(VI_TO_EN, room)).toEqual(VI_TO_EN);
    expect(room).not.toHaveBeenCalled();
  });

  it('is the room’s remembered pair when none was sent or it does not parse', async () => {
    expect(await startPairOf(undefined, () => Promise.resolve(ZH_TO_VI))).toEqual(ZH_TO_VI);
    expect(
      await startPairOf({ source: 'xx', target: 'vi' }, () => Promise.resolve(ZH_TO_VI)),
    ).toEqual(ZH_TO_VI);
  });

  it('is left to the account when the room remembers nothing', async () => {
    expect(await startPairOf(undefined, () => Promise.resolve(undefined))).toBeUndefined();
  });

  it('is made representable: no detect into a language it cannot be detected into', () => {
    expect(parseCallPair({ source: 'detect', target: 'zh' })).toEqual({
      source: 'vi',
      target: 'zh',
    });
    expect(parseCallPair({ source: 'vi', target: 'vi' })).toBeUndefined();
  });
});

describe('a pair chosen for a call', () => {
  function setup({ room = true, captured = null as number | null } = {}) {
    const remembered: [string | undefined, SessionLanguagePair][] = [];
    const deps: CallPairChangeDeps = {
      remember: vi.fn((url: string | undefined, pair: SessionLanguagePair) => {
        remembered.push([url, pair]);
        return Promise.resolve(room);
      }),
      recordAccountPair: vi.fn(() => Promise.resolve()),
      capturedTabId: () => captured,
      reopen: vi.fn(() => Promise.resolve()),
    };
    return { deps, remembered };
  }

  it('is remembered for the room, and the account is left alone', async () => {
    const { deps, remembered } = setup();
    expect(await changeCallPair({ id: 4, url: MEET }, VI_TO_EN, deps)).toEqual(VI_TO_EN);
    expect(remembered).toEqual([[MEET, VI_TO_EN]]);
    expect(deps.recordAccountPair).not.toHaveBeenCalled();
    expect(deps.reopen).not.toHaveBeenCalled();
  });

  it('reopens the capture of the tab it was chosen in, on that pair', async () => {
    const { deps } = setup({ captured: 4 });
    await changeCallPair({ id: 4, url: MEET }, VI_TO_EN, deps);
    expect(deps.reopen).toHaveBeenCalledWith(4, VI_TO_EN);
  });

  it('leaves a capture running in another tab alone', async () => {
    const { deps } = setup({ captured: 9 });
    await changeCallPair({ id: 4, url: MEET }, VI_TO_EN, deps);
    expect(deps.reopen).not.toHaveBeenCalled();
  });

  it('goes to the account on a page that names no room, the only place to keep it', async () => {
    const { deps } = setup({ room: false });
    await changeCallPair({ id: 4, url: 'https://meet.google.com/' }, VI_TO_EN, deps);
    expect(deps.recordAccountPair).toHaveBeenCalledWith(VI_TO_EN);
  });

  it('still reaches the capture when the room memory cannot be written', async () => {
    const { deps } = setup({ captured: 4 });
    deps.remember = () => Promise.reject(new Error('quota'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await changeCallPair({ id: 4, url: MEET }, VI_TO_EN, deps);
    expect(deps.reopen).toHaveBeenCalledWith(4, VI_TO_EN);
    // A failed write is not a page without a room: other rooms' default stays.
    expect(deps.recordAccountPair).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('changes nothing for a pair that does not parse', async () => {
    const { deps, remembered } = setup({ captured: 4 });
    expect(await changeCallPair({ id: 4, url: MEET }, { source: 'en' }, deps)).toBeUndefined();
    expect(remembered).toEqual([]);
    expect(deps.reopen).not.toHaveBeenCalled();
  });
});
