import { describe, expect, it } from 'vitest';
import { outboundPairOf } from './outbound-language-pair';

describe('outboundPairOf', () => {
  it('reverses a declared pair', () => {
    expect(outboundPairOf({ source: 'en', target: 'vi' })).toEqual({ source: 'vi', target: 'en' });
    expect(outboundPairOf({ source: 'zh', target: 'en' })).toEqual({ source: 'en', target: 'zh' });
  });

  // The user speaks what they read, and is heard in the other identifiable language.
  it('runs a detect pair from its target into the other identifiable language', () => {
    expect(outboundPairOf({ source: 'detect', target: 'vi' })).toEqual({
      source: 'vi',
      target: 'en',
    });
    expect(outboundPairOf({ source: 'detect', target: 'en' })).toEqual({
      source: 'en',
      target: 'vi',
    });
  });

  it('still answers a declared pair for detect into a target it cannot detect into', () => {
    const pair = outboundPairOf({ source: 'detect', target: 'zh' });
    expect(pair.source).toBe('zh');
    expect(pair.target).not.toBe('zh');
    expect(pair.target).not.toBe('detect');
  });
});
