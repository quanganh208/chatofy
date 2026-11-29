/**
 * The conversation mode this phone last used, so Translate opens the way it was left.
 *
 * Kept on the phone rather than in the account: on web the mode is the page the reader
 * opened, not a setting, and there is no account field for it.
 */

import * as SecureStore from 'expo-secure-store';
import type { ConversationMode } from './translate-mode';

const KEY = 'chatofy.translateMode';

export function parseConversationMode(raw: unknown): ConversationMode | null {
  return raw === 'one-way' || raw === 'two-way' ? raw : null;
}

export function readRememberedMode(): ConversationMode {
  try {
    return parseConversationMode(SecureStore.getItem(KEY)) ?? 'one-way';
  } catch {
    return 'one-way';
  }
}

export function rememberMode(mode: ConversationMode): void {
  try {
    SecureStore.setItem(KEY, mode);
  } catch {
    // Only where the next visit opens depends on it.
  }
}
