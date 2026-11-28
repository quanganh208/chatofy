/**
 * The interface language this phone last applied, kept in the OS keystore beside the
 * remembered theme. Read synchronously before the first render, so a cold start opens
 * in the language the reader last saw instead of flashing English while `/auth/me`
 * answers.
 */

import * as SecureStore from 'expo-secure-store';
import type { Locale } from '@chatofy/i18n';
import { asLocale } from './resolve-locale';

const KEY = 'chatofy.locale';

export function readRememberedLocale(): Locale | null {
  try {
    return asLocale(SecureStore.getItem(KEY));
  } catch {
    return null;
  }
}

export function rememberLocale(locale: Locale): void {
  try {
    SecureStore.setItem(KEY, locale);
  } catch {
    // Only the next cold start's first frame depends on it.
  }
}
