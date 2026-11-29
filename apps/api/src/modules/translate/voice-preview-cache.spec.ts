import { describe, expect, it, vi } from 'vitest';
import type { VoicePreviewResponse } from '@chatofy/types';
import { VoicePreviewCache } from './voice-preview-cache';

const KEY = { language: 'vi', gender: 'female', voice: 'p225', speed: 1 };
const audio = (tag: string): VoicePreviewResponse => ({
  audioBase64: tag,
  audioMimeType: 'audio/wav',
});

describe('VoicePreviewCache', () => {
  it('synthesizes an identical request once', async () => {
    const cache = new VoicePreviewCache();
    const synthesize = vi.fn().mockResolvedValue(audio('a'));

    await expect(cache.get(KEY, synthesize)).resolves.toEqual(audio('a'));
    await expect(cache.get({ ...KEY }, synthesize)).resolves.toEqual(
      audio('a'),
    );
    expect(synthesize).toHaveBeenCalledOnce();
  });

  it('shares a synthesis still in flight', async () => {
    const cache = new VoicePreviewCache();
    const synthesize = vi.fn().mockResolvedValue(audio('a'));

    await Promise.all([cache.get(KEY, synthesize), cache.get(KEY, synthesize)]);
    expect(synthesize).toHaveBeenCalledOnce();
  });

  it('keys on every field that changes the audio', async () => {
    const cache = new VoicePreviewCache();
    const synthesize = vi.fn().mockResolvedValue(audio('a'));

    await cache.get(KEY, synthesize);
    await cache.get({ ...KEY, language: 'en' }, synthesize);
    await cache.get({ ...KEY, gender: 'male' }, synthesize);
    await cache.get({ ...KEY, voice: undefined }, synthesize);
    await cache.get({ ...KEY, speed: 1.5 }, synthesize);
    expect(synthesize).toHaveBeenCalledTimes(5);
  });

  it('does not keep a failure', async () => {
    const cache = new VoicePreviewCache();
    const synthesize = vi
      .fn()
      .mockRejectedValueOnce(new Error('sidecar down'))
      .mockResolvedValue(audio('a'));

    await expect(cache.get(KEY, synthesize)).rejects.toThrow('sidecar down');
    await expect(cache.get(KEY, synthesize)).resolves.toEqual(audio('a'));
    expect(synthesize).toHaveBeenCalledTimes(2);
  });

  it('synthesizes again once an entry is older than its lifetime', async () => {
    let now = 0;
    const cache = new VoicePreviewCache(32, 1000, () => now);
    const synthesize = vi.fn().mockResolvedValue(audio('a'));

    await cache.get(KEY, synthesize);
    now = 999;
    await cache.get(KEY, synthesize);
    now = 1000;
    await cache.get(KEY, synthesize);
    expect(synthesize).toHaveBeenCalledTimes(2);
  });

  it('drops the least recently used entry past its bound', async () => {
    const cache = new VoicePreviewCache(2);
    const synthesize = vi.fn().mockResolvedValue(audio('a'));
    const vi1 = KEY;
    const en = { ...KEY, language: 'en' };
    const zh = { ...KEY, language: 'zh' };

    await cache.get(vi1, synthesize);
    await cache.get(en, synthesize);
    await cache.get(vi1, synthesize); // used again: `en` is now the oldest
    await cache.get(zh, synthesize); // evicts `en`
    expect(synthesize).toHaveBeenCalledTimes(3);

    await cache.get(vi1, synthesize);
    expect(synthesize).toHaveBeenCalledTimes(3);
    await cache.get(en, synthesize);
    expect(synthesize).toHaveBeenCalledTimes(4);
  });
});
