import { useCallback, useEffect, useState } from 'react';
import { loadAccessToken, verifyAccessToken } from '../access-token';
import { loadSettings, WEB_BASE_URL } from '../settings';
import { onSignedInChanged } from '../token-storage';
import {
  beginWebSignIn,
  clearPendingWebSignIn,
  loadPendingWebSignIn,
  onPendingWebSignInChanged,
  openWebSignIn as startWebSignIn,
  resumeWebSignInUrl,
} from '../web-sign-in';

/**
 * Whether this browser holds a session, and the web sign-in that gets it one.
 *
 * The same flow the popup has always used (`src/web-sign-in.ts`): the page opens
 * `/extension/connect` in a tab, the person signs in there, and the worker stores
 * the session. A tab page outlives that, unlike the popup, so it follows the
 * session as it changes rather than reading it once: signing in elsewhere, or out
 * from the settings page in another tab, is reflected here as it happens.
 *
 * `signedIn` is `undefined` until storage answers, which is not the same as signed
 * out: the sign-in prompt must not flash at someone who is signed in.
 */
export function useWebSignIn() {
  const [signedIn, setSignedIn] = useState<boolean>();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let current = true;
    void Promise.all([loadAccessToken(), loadPendingWebSignIn().catch(() => null)]).then(
      ([token, handshake]) => {
        if (!current) return;
        setSignedIn(token !== null);
        setPending(handshake !== null);
        if (token === null) return;
        // Painted from storage first, then corrected — as the popup does: a stored
        // token is not proof the session is alive (a password reset revokes it), and
        // only a definite refusal downgrades. The check never upgrades.
        void loadSettings()
          .then((settings) => verifyAccessToken(settings.apiBaseUrl))
          .then((valid) => {
            if (current && !valid) setSignedIn(false);
          })
          .catch(() => undefined);
      },
    );
    const stopSession = onSignedInChanged((now) => {
      setSignedIn(now);
      if (now) setPending(false);
    });
    // Started or ended elsewhere: the worker drops the handshake after the API
    // refuses its code, and the page goes back to its single way in.
    const stopPending = onPendingWebSignInChanged(setPending);
    return () => {
      current = false;
      stopSession();
      stopPending();
    };
  }, []);

  const open = useCallback(() => {
    void startWebSignIn(WEB_BASE_URL, (url) => {
      setPending(true);
      return chrome.tabs.create({ url });
    }).catch((error: unknown) => console.warn('[chatofy] could not open sign-in', error));
  }, []);

  /** The same page with the same challenge, or a fresh start if it aged out meanwhile. */
  const reopen = useCallback(() => {
    void (async () => {
      const resumed = await resumeWebSignInUrl(WEB_BASE_URL);
      const url = resumed ?? (await beginWebSignIn(WEB_BASE_URL));
      if (resumed === null) setPending(true);
      await chrome.tabs.create({ url });
    })().catch((error: unknown) => console.warn('[chatofy] could not reopen sign-in', error));
  }, []);

  const cancel = useCallback(() => {
    setPending(false);
    void clearPendingWebSignIn().catch(() => undefined);
  }, []);

  return { signedIn, pending, open, reopen, cancel };
}

export type WebSignIn = ReturnType<typeof useWebSignIn>;
