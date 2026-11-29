import { useCallback, useEffect, useState } from 'react';
import type { Locale } from '@chatofy/i18n';
import { saveAccountLocale } from '../account-locale';
import { locale } from '../i18n';
import { loadSettings } from '../settings';
import { loadAccessToken, onSignedInChanged } from '../token-storage';

/**
 * The interface-language picker's state, for the settings page.
 *
 * Its own hook rather than a field of `useAccountSettings`: this is not a
 * preference in the account document, it is `locale` on `/auth/me`, written by a
 * different route and kept under a different key. Signed in is read from the
 * stored session, and followed, so signing out in the Account section disables
 * the picker without a reload.
 *
 * A choice is not shown as made until the API took it. On success the stored key
 * changes and the page reloads into the new language (`mount-page.tsx`), so the
 * value shown while the write is in flight is the one asked for; on failure it
 * goes back to the language the page is in, and `failed` says why.
 */
export function useAccountLocale() {
  const [signedIn, setSignedIn] = useState<boolean>();
  const [apiBaseUrl, setApiBaseUrl] = useState<string>();
  const [pending, setPending] = useState<Locale>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    void loadAccessToken()
      .then((token) => current && setSignedIn(token !== null))
      .catch(() => current && setSignedIn(false));
    void loadSettings()
      .then((settings) => current && setApiBaseUrl(settings.apiBaseUrl))
      .catch((error: unknown) => console.warn('[chatofy] could not read the settings', error));
    const stop = onSignedInChanged(setSignedIn);
    return () => {
      current = false;
      stop();
    };
  }, []);

  const choose = useCallback(
    (next: Locale) => {
      if (apiBaseUrl === undefined || pending !== undefined || next === locale) return;
      setPending(next);
      setFailed(false);
      void saveAccountLocale(apiBaseUrl, next).then((saved) => {
        setPending(undefined);
        setFailed(!saved);
      });
    },
    [apiBaseUrl, pending],
  );

  return {
    /** The language shown: the one asked for while its write is in flight. */
    value: pending ?? locale,
    signedIn: signedIn === true,
    /** Ready to write: signed in, the API known, no write already in flight. */
    canChoose: signedIn === true && apiBaseUrl !== undefined && pending === undefined,
    failed,
    choose,
  };
}
