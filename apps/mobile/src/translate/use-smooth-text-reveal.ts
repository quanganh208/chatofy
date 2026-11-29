/**
 * Types a live line in, grapheme by grapheme, and morphs it word by word when the
 * recogniser revises it — the same engine web runs (`@chatofy/realtime-client`'s
 * `smooth-text-reveal`), driven here by `requestAnimationFrame`. It catches up by
 * typing faster, never by jumping, so a line that arrives in bursts reads as
 * continuous speech.
 *
 * Instant instead of animated when the phone asks for reduced motion, and the line
 * snaps to its target when the app goes to the background, where frames stop.
 */

import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import {
  createRevealState,
  needsFrame,
  retarget,
  settledAt,
  stepReveal,
  type RevealOptions,
  type RevealState,
} from '@chatofy/realtime-client';

const FIRST_FRAME_MS = 16;
const MAX_FRAME_MS = 100;

export interface SmoothRevealOptions {
  initialIntervalMs: number;
  holdWhileShorter?: boolean;
  maxGraphemesPerFrame?: number;
}

/** Whether the phone asks for reduced motion, kept current while mounted. */
function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then(
      (on) => alive && setReduced(on),
      () => undefined,
    );
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduced;
}

export function useSmoothTextReveal(target: string, options: SmoothRevealOptions): string {
  const { initialIntervalMs, holdWhileShorter = false, maxGraphemesPerFrame } = options;
  const reduced = useReducedMotion();
  const [shown, setShown] = useState('');
  const stateRef = useRef<RevealState | null>(null);
  const frameRef = useRef<number | null>(null);
  const lastAtRef = useRef<number | null>(null);

  useEffect(() => {
    const opts: RevealOptions = {
      initialIntervalMs,
      holdWhileShorter,
      ...(maxGraphemesPerFrame === undefined ? {} : { maxGraphemesPerFrame }),
    };
    const cancel = () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      lastAtRef.current = null;
    };
    const snap = () => {
      cancel();
      const state = stateRef.current;
      if (!state) return;
      stateRef.current = settledAt(state, state.pending ?? state.target);
      setShown(stateRef.current.shown);
    };
    const tick = (timestamp: number) => {
      frameRef.current = null;
      const state = stateRef.current;
      if (!state) return;
      const last = lastAtRef.current;
      const frameMs =
        last === null ? FIRST_FRAME_MS : Math.min(MAX_FRAME_MS, Math.max(0, timestamp - last));
      lastAtRef.current = timestamp;
      const next = stepReveal(state, performance.now(), frameMs);
      stateRef.current = next;
      if (next.shown !== state.shown) setShown(next.shown);
      if (needsFrame(next)) frameRef.current = requestAnimationFrame(tick);
      else lastAtRef.current = null;
    };

    const now = performance.now();
    stateRef.current = retarget(
      stateRef.current ?? createRevealState(opts, now),
      target,
      now,
      opts,
    );
    if (reduced || AppState.currentState !== 'active') snap();
    else if (frameRef.current === null && needsFrame(stateRef.current)) {
      frameRef.current = requestAnimationFrame(tick);
    }

    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') snap();
    });
    return () => {
      sub.remove();
      cancel();
    };
  }, [target, reduced, initialIntervalMs, holdWhileShorter, maxGraphemesPerFrame]);

  return reduced ? target : shown;
}
