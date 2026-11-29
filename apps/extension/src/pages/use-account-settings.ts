import { useCallback, useEffect, useRef, useState } from 'react';
import type { PreferencesSync } from '@chatofy/api-client';
import type { LanguageCode, TranslationContext } from '@chatofy/types';
import type { CaptureSettings, CaptureVoicePatch, ExtensionMessage } from '../messages';
import { followMicrophonePermission } from '../microphone-permission';
import { outboundPairOf } from '../outbound-language-pair';
import {
  captureVoicesOf,
  patchFromSynced,
  syncedFieldsOf,
  withVoicePatch,
} from '../preferences-mapping';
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
 * - the pair, `outbound` and the mic switches also go to the worker's `settings`
 *   message, and the voice to its `voice` message, because only the worker can
 *   bring a change into a running capture.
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
    (patch: Partial<Pick<CaptureSettings, 'languagePair' | 'outbound' | 'micProcessing'>>) => {
      const store = storeRef.current;
      if (store && patch.languagePair) {
        const accountPatch = patchFromSynced(store.getState().preferences, {
          languagePair: patch.languagePair,
        });
        if (accountPatch) {
          store.update(accountPatch);
          void store.flush();
        }
      }
      const next = setSettings((current) => {
        if (!current) return current;
        const merged = { ...current, ...patch };
        // The voices follow the languages that are spoken, and both legs' languages
        // move with the pair.
        if (store && patch.languagePair) {
          Object.assign(merged, captureVoicesOf(store.getState().preferences, merged.languagePair));
        }
        return merged;
      });
      if (!next) return;
      void chrome.runtime
        .sendMessage({
          to: 'worker',
          type: 'settings',
          languagePair: next.languagePair,
          outbound: next.outbound,
          micProcessing: next.micProcessing,
        })
        .catch(() => undefined);
    },
    [setSettings],
  );

  /**
   * Change how one language is spoken: the meeting's (the pair's target) unless
   * `language` names another, such as the language the other people hear.
   *
   * `persist: false` is a value still being dragged: shown here and handed to the
   * worker to apply live, but not written to the account, so one drag is one
   * write when it is let go (`persist: true`).
   */
  const setVoice = useCallback(
    (patch: CaptureVoicePatch, persist: boolean, language?: LanguageCode) => {
      const store = storeRef.current;
      if (store && persist) {
        const accountPatch = patchFromSynced(store.getState().preferences, {
          voice: patch,
          voiceLanguage: language,
        });
        if (accountPatch) {
          store.update(accountPatch);
          void store.flush();
        }
      }
      setSettings((current) => {
        if (!current) return current;
        const target = current.languagePair.target;
        if (language === undefined || language === target) {
          return { ...current, voice: withVoicePatch(current.voice, patch) };
        }
        if (language === outboundPairOf(current.languagePair).target) {
          return { ...current, outboundVoice: withVoicePatch(current.outboundVoice, patch) };
        }
        return current;
      });
      void chrome.runtime
        .sendMessage({
          to: 'worker',
          type: 'voice',
          patch,
          persist,
          language,
        } satisfies ExtensionMessage)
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
    /** Whether there is an account to write to; signed out the voice is not offered. */
    signedIn: signedIn === true,
    theme,
    settings,
    contexts,
    // Only while the outbound leg is on: someone who has not turned it on has no
    // use for the microphone.
    microphoneNeeded: Boolean(settings?.outbound) && !micGranted,
    change,
    setVoice,
    setContext,
    setTheme,
    disposeStore,
  };
}

export type AccountSettings = ReturnType<typeof useAccountSettings>;
