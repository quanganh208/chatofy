import { useCallback, useEffect, useRef, useState } from 'react';
import type { PreferencesSync } from '@chatofy/api-client';
import type { TranslationContext } from '@chatofy/types';
import type { CaptureSettings } from '../messages';
import { followMicrophonePermission } from '../microphone-permission';
import { patchFromSynced, syncedFieldsOf } from '../preferences-mapping';
import { createExtensionPreferences } from '../preferences-store';
import { dropLegacySyncedSettings, loadSettings } from '../settings';
import { applyTheme, dropLegacyTheme, loadTheme, type ThemeChoice } from '../theme';
import { listTranslationContexts } from '../translation-contexts';
import { useLatestState } from '../use-latest-state';
import { followCachedPreferences, followLocalSettings } from './storage-follow';

/**
 * The capture settings, the theme and the AI Contexts, for a tab page.
 *
 * The same stores and write paths the popup uses, so a choice made here is the
 * same write a choice made there is:
 *
 * - the pair, the voice, the context and the theme are the account's, written
 *   through a preferences store this page keeps while it is open and signed in;
 * - the pair, the voice, `outbound` and the mic switches also go to the worker's
 *   `settings` message, because only the worker can reopen a running capture for
 *   a change to take effect.
 *
 * Unlike the popup this page lives for minutes, and the overlay changes `outbound`
 * and the pair from the call tab meanwhile. So the local settings and the account
 * cache are FOLLOWED, not read once: a page holding a stale `outbound` would send
 * it back to the worker with the next unrelated change and undo the overlay's.
 */
export function useAccountSettings(signedIn: boolean | undefined) {
  const [theme, setThemeState] = useState<ThemeChoice>();
  const [settings, setSettings] = useLatestState<CaptureSettings>();
  const [contexts, setContexts] = useState<TranslationContext[]>([]);
  const [micGranted, setMicGranted] = useState(true);
  const storeRef = useRef<PreferencesSync>(null);

  useEffect(() => {
    void loadTheme().then(setThemeState);
    void loadSettings().then((stored) => setSettings(() => stored));
    // Followed, not read once: the grant is given on another tab, the grant page,
    // while this page stays open on the switch that needed it.
    const stopMicrophone = followMicrophonePermission((state) =>
      setMicGranted(state === 'granted'),
    );
    const stopLocal = followLocalSettings(() => {
      void loadSettings().then((stored) =>
        setSettings((current) =>
          current
            ? {
                ...current,
                outbound: stored.outbound,
                micProcessing: stored.micProcessing,
                reportMetrics: stored.reportMetrics,
              }
            : stored,
        ),
      );
    });
    return () => {
      stopLocal();
      stopMicrophone();
    };
  }, [setSettings]);

  const apiBaseUrl = settings?.apiBaseUrl;

  useEffect(() => {
    if (signedIn !== true || !apiBaseUrl) {
      setContexts([]);
      return;
    }
    let current = true;
    // Never throws: a failure reads as an empty list.
    void listTranslationContexts(apiBaseUrl).then((result) => {
      if (current) setContexts(result.contexts);
    });

    const store = createExtensionPreferences(apiBaseUrl);
    storeRef.current = store;
    const apply = () => {
      const { preferences } = store.getState();
      setSettings((now) => (now ? { ...now, ...syncedFieldsOf(preferences) } : now));
      applyTheme(preferences.theme);
      setThemeState(preferences.theme);
    };
    const unsubscribe = store.subscribe(apply);
    // The worker writes the pair and the voice into the cache from its own context.
    const stopCache = followCachedPreferences(store);

    // Old per-browser values are forgotten, not carried over.
    void dropLegacyTheme();
    void dropLegacySyncedSettings();
    // Not held while a capture runs, unlike the popup's store: nothing on this page
    // is the running capture, which read its pair, voice and context when it opened
    // and is reopened only through the worker's `settings` message.
    void store.start();

    return () => {
      current = false;
      stopCache();
      unsubscribe();
      void store.flush().finally(() => store.dispose());
      storeRef.current = null;
    };
  }, [signedIn, apiBaseUrl, setSettings]);

  const change = useCallback(
    (
      patch: Partial<
        Pick<CaptureSettings, 'languagePair' | 'voiceGender' | 'outbound' | 'micProcessing'>
      >,
    ) => {
      const store = storeRef.current;
      if (store && (patch.languagePair || patch.voiceGender)) {
        const accountPatch = patchFromSynced(store.getState().preferences, {
          languagePair: patch.languagePair,
          voiceGender: patch.voiceGender,
        });
        if (accountPatch) {
          store.update(accountPatch);
          void store.flush();
        }
      }
      const next = setSettings((current) => {
        if (!current) return current;
        const merged = { ...current, ...patch };
        // The voice follows the language that is spoken.
        if (store && patch.languagePair && patch.voiceGender === undefined) {
          merged.voiceGender = syncedFieldsOf(store.getState().preferences).voiceGender;
        }
        return merged;
      });
      if (!next) return;
      void chrome.runtime
        .sendMessage({
          to: 'worker',
          type: 'settings',
          languagePair: next.languagePair,
          voiceGender: next.voiceGender,
          outbound: next.outbound,
          micProcessing: next.micProcessing,
        })
        .catch(() => undefined);
    },
    [setSettings],
  );

  /** Resolved at the START of a capture, so it goes to the account and not the worker. */
  const setContext = useCallback(
    (contextId: string | undefined) => {
      const store = storeRef.current;
      if (store) {
        store.update({ contextId: contextId ?? null });
        void store.flush();
      }
      setSettings((current) => (current ? { ...current, contextId } : current));
    },
    [setSettings],
  );

  /** Appearance is not a capture setting: it goes to the account, never the worker. */
  const setTheme = useCallback((choice: ThemeChoice) => {
    applyTheme(choice);
    setThemeState(choice);
    const store = storeRef.current;
    if (store) {
      store.update({ theme: choice });
      void store.flush();
    }
  }, []);

  /** Dropped before a sign-out, so nothing it holds is written back after the tokens go. */
  const disposeStore = useCallback(async () => {
    await storeRef.current?.dispose(true);
    storeRef.current = null;
  }, []);

  return {
    theme,
    settings,
    contexts,
    // Only while the outbound leg is on: someone who has not turned it on has no
    // use for the microphone.
    microphoneNeeded: Boolean(settings?.outbound) && !micGranted,
    change,
    setContext,
    setTheme,
    disposeStore,
  };
}

export type AccountSettings = ReturnType<typeof useAccountSettings>;
