import { useEffect, useState } from 'react';
import type { LanguageCode, TtsVoice } from '@chatofy/types';
import { listVoiceCatalog } from '../voice-catalog';

/**
 * The voices a language can be spoken in, for a picker.
 *
 * Three states, not two: `loading` carries an empty list too, and reading that
 * as "no choice" made web's picker vanish for the length of the request and
 * appear under the reader's pointer.
 */
export interface VoiceCatalogState {
  status: 'loading' | 'ready' | 'failed';
  voices: TtsVoice[];
  speedAdjustable?: boolean;
}

const LOADING: VoiceCatalogState = { status: 'loading', voices: [] };
/** Signed out there is no account to choose for, so there is nothing to list. */
const NOTHING: VoiceCatalogState = { status: 'ready', voices: [] };

export function useVoiceCatalog(
  apiBaseUrl: string | undefined,
  language: LanguageCode,
  signedIn: boolean,
): VoiceCatalogState {
  const [state, setState] = useState<{ key: string; catalog: VoiceCatalogState } | null>(null);
  const key = `${apiBaseUrl ?? ''} ${language}`;
  const asks = signedIn && apiBaseUrl !== undefined;

  useEffect(() => {
    if (!asks || apiBaseUrl === undefined) return;
    let current = true;
    // Never throws: a failure is a state.
    void listVoiceCatalog(apiBaseUrl, language).then((result) => {
      if (current) setState({ key, catalog: result });
    });
    return () => {
      current = false;
    };
  }, [asks, apiBaseUrl, language, key]);

  if (!asks) return NOTHING;
  // An answer for another language is not this one's: a pair changed mid-request.
  return state?.key === key ? state.catalog : LOADING;
}
