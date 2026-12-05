/**
 * The interface language, for every screen.
 *
 * Screens used to build `createTranslator(en)` at module level, so the app read English
 * whatever the account had chosen. The dictionaries were already shared with web
 * (`@chatofy/i18n`); what was missing was a locale. This provider decides it
 * (`resolveLocale`) and hands out the matching translator through `useT()`.
 *
 * The account's choice is read from `/auth/me`, not from the stored session, so a
 * language picked on web since this phone signed in is honoured here too. Changing it
 * writes `User.locale` — the field web reads — and is applied at once, before the
 * request returns; a refused write puts the previous language back, and `setLocale`
 * resolves `false` so the screen that asked can say so. Only the newest pick's answer
 * is acted on (`createPickSequence`).
 */

import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createTranslator, en, vi, zh, type Locale, type Translate } from '@chatofy/i18n';
import { getMe, updateMe } from '@/clients/api-client';
import { deviceLanguageTags } from '@/native/optional-native';
import { useAuth } from '@/providers/auth-provider';
import { createPickSequence } from './latest-pick';
import { readRememberedLocale, rememberLocale } from './remembered-locale';
import { resolveLocale } from './resolve-locale';

const DICTIONARIES = { en, vi, zh } as const;

/** Built once per locale and shared, so switching back and forth costs nothing. */
const translators = new Map<Locale, Translate>();
function translatorFor(locale: Locale): Translate {
  let t = translators.get(locale);
  if (!t) {
    t = createTranslator(DICTIONARIES[locale]);
    translators.set(locale, t);
  }
  return t;
}

export const meQueryKey = ['auth', 'me'] as const;

interface LocaleContextValue {
  locale: Locale;
  t: Translate;
  /** Applies `next` now and saves it to the account when signed in. */
  /**
   * Resolves `false` when the account refused it and the previous language is back;
   * `true` when it was saved, nothing needed saving, or a newer pick replaced it.
   */
  setLocale: (next: Locale) => Promise<boolean>;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const signedIn = session !== null;
  const queryClient = useQueryClient();

  // Read once: these do not change while the app runs in a way worth following.
  const [remembered] = useState(readRememberedLocale);
  const [device] = useState(deviceLanguageTags);
  // A choice made on this phone while signed out, or before the account answers.
  const [chosen, setChosen] = useState<Locale | null>(null);

  const me = useQuery({ queryKey: meQueryKey, queryFn: getMe, enabled: signedIn });

  const locale = resolveLocale({
    account: chosen ?? (session ? (me.data?.locale ?? session.user.locale) : null),
    remembered,
    device,
  });

  useEffect(() => {
    rememberLocale(locale);
  }, [locale]);

  const [picks] = useState(createPickSequence);

  const setLocale = useCallback(
    async (next: Locale): Promise<boolean> => {
      setChosen(next);
      if (!signedIn) return true;
      const pick = picks.start();
      try {
        const user = await updateMe({ locale: next });
        if (picks.isLatest(pick)) {
          queryClient.setQueryData(meQueryKey, user);
          setChosen(null);
        }
        return true;
      } catch {
        if (!picks.isLatest(pick)) return true;
        // The account kept the old value, so the phone goes back to showing it.
        setChosen(null);
        return false;
      }
    },
    [signedIn, picks, queryClient],
  );

  const value = useMemo(
    () => ({ locale, t: translatorFor(locale), setLocale }),
    [locale, setLocale],
  );

  return <LocaleContext value={value}>{children}</LocaleContext>;
}

function useLocaleContext(): LocaleContextValue {
  const value = use(LocaleContext);
  if (!value) throw new Error('useLocale and useT must be used inside <LocaleProvider>');
  return value;
}

/** The translator for the interface language. */
export function useT(): Translate {
  return useLocaleContext().t;
}

/** The interface language, and the way to change it. */
export function useLocale(): Pick<LocaleContextValue, 'locale' | 'setLocale'> {
  const { locale, setLocale } = useLocaleContext();
  return { locale, setLocale };
}
