// @vitest-environment happy-dom
import { act, StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLatestState } from './use-latest-state';

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  document.body.replaceChildren();
});

describe('useLatestState', () => {
  it('runs each update once, even under StrictMode, and hands back the next value', () => {
    const updater = vi.fn((current: number | undefined) => (current ?? 0) + 1);
    const returned: Array<number | undefined> = [];
    let update: ReturnType<typeof useLatestState<number>>[1] = () => undefined;
    let shown: number | undefined;
    function Probe() {
      const [value, set] = useLatestState<number>();
      update = set;
      useEffect(() => {
        shown = value;
      }, [value]);
      return null;
    }
    const root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() => {
      root.render(
        <StrictMode>
          <Probe />
        </StrictMode>,
      );
    });

    act(() => {
      returned.push(update(updater));
      // Two in a row before a render: the second builds on the first.
      returned.push(update(updater));
    });

    expect(updater).toHaveBeenCalledTimes(2);
    expect(returned).toEqual([1, 2]);
    expect(shown).toBe(2);
    act(() => root.unmount());
  });
});
