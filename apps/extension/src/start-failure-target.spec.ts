import { describe, expect, it } from 'vitest';
import { startFailureTarget } from './start-failure-target';

describe('startFailureTarget', () => {
  it('replaces the state when nothing is recorded and the failure is about that tab', () => {
    expect(startFailureTarget(false, 4, 4)).toEqual({ kind: 'replace' });
    expect(startFailureTarget(false, null, undefined)).toEqual({ kind: 'replace' });
  });

  it('tells the asking tab, not a stale earlier target, when nothing is recorded', () => {
    expect(startFailureTarget(false, 1, 2)).toEqual({ kind: 'askingTab', tabId: 2 });
    expect(startFailureTarget(false, null, 2)).toEqual({ kind: 'askingTab', tabId: 2 });
  });

  it('tells the asking tab, not the recorded one, when a second tab fails to start', () => {
    expect(startFailureTarget(true, 1, 2)).toEqual({ kind: 'askingTab', tabId: 2 });
  });

  it('keeps the indicator on the recorded tab when the failure is about it', () => {
    expect(startFailureTarget(true, 1, 1)).toEqual({ kind: 'keepCapture' });
  });

  it('keeps the indicator when the asking tab is unknown', () => {
    expect(startFailureTarget(true, 1, undefined)).toEqual({ kind: 'keepCapture' });
  });
});
