/**
 * The browser's microphone processing, kept on THIS device.
 *
 * The one translate setting that does not follow the account: echo cancellation,
 * noise suppression and gain control answer to a machine's microphone and speakers,
 * and the right chain for a headset on a laptop is the wrong one for a phone held
 * at arm's length. Everything else a reader sets lives in the account document
 * (`translate-settings-preferences.ts`).
 *
 * Every storage touch is wrapped: Safari private mode and a disabled-storage policy
 * throw on access, and a microphone setting must never take a screen down with it.
 */
import { DEFAULT_MIC_PROCESSING, type MicProcessing } from '@chatofy/types';
import { parseMicProcessing } from '@/lib/translate-settings';

export const MIC_PROCESSING_STORAGE_KEY = 'chatofy.mic-processing';

const listeners = new Set<() => void>();

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parseJson(raw: string | null): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * Memoised on the raw string, so `useSyncExternalStore` sees the same object until
 * the stored value actually changes — a fresh object per read would re-render
 * forever.
 */
let memo: { raw: string | null; value: MicProcessing } | null = null;

export function loadMicProcessing(): MicProcessing {
  if (typeof window === 'undefined') return DEFAULT_MIC_PROCESSING;
  const raw = readRaw(MIC_PROCESSING_STORAGE_KEY);
  if (memo && memo.raw === raw) return memo.value;
  const value = parseMicProcessing(parseJson(raw));
  memo = { raw, value };
  return value;
}

export function saveMicProcessing(value: MicProcessing): void {
  try {
    localStorage.setItem(MIC_PROCESSING_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Applied for this visit through the listeners below; it just will not outlive it.
  }
  for (const listener of listeners) listener();
}

/** This tab's writes, and another tab's through the `storage` event. */
export function subscribeMicProcessing(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === MIC_PROCESSING_STORAGE_KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}
