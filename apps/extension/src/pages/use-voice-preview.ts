import { useCallback, useEffect, useRef, useState } from 'react';
import type { LanguageCode, VoicePreviewRequest } from '@chatofy/types';
import { t } from '../i18n';
import { fetchVoicePreview } from '../voice-preview';

/**
 * The settings page's voice sample: one at a time, for whichever language's
 * button was pressed last.
 *
 * One player for the page, not one per button, so pressing the second
 * language's sample stops the first instead of talking over it. It plays here,
 * on this machine, at the volume set beside it — never into a meeting, which is
 * why the overlay's quick menu has no sample button.
 */
export interface VoicePreviewState {
  /** The language being fetched or played, or null at rest. */
  language: LanguageCode | null;
  phase: 'idle' | 'loading' | 'playing';
  /** The last press that failed, worded for the reader; cleared by the next press. */
  failure: { language: LanguageCode; message: string } | null;
}

const IDLE: VoicePreviewState = { language: null, phase: 'idle', failure: null };

const clampVolume = (volume: number) => Math.min(1, Math.max(0, volume));

export function useVoicePreview(apiBaseUrl: string | undefined) {
  const [state, setState] = useState<VoicePreviewState>(IDLE);
  const audio = useRef<HTMLAudioElement | null>(null);
  // Which press is current, so an answer that lands after Stop, or after a
  // second press, is dropped instead of played.
  const run = useRef(0);

  const release = useCallback(() => {
    run.current += 1;
    const playing = audio.current;
    audio.current = null;
    if (playing) {
      playing.onended = null;
      playing.onerror = null;
      playing.pause();
    }
  }, []);

  const stop = useCallback(() => {
    release();
    setState(IDLE);
  }, [release]);

  useEffect(() => release, [release]);

  const play = useCallback(
    async (request: VoicePreviewRequest, volume: number) => {
      release();
      const mine = run.current;
      const { language } = request;
      const fail = (message: string) => {
        if (run.current !== mine) return;
        release();
        setState({ language: null, phase: 'idle', failure: { language, message } });
      };
      if (apiBaseUrl === undefined) return fail(t('extension.settings.voicePreviewFailed'));
      setState({ language, phase: 'loading', failure: null });

      const result = await fetchVoicePreview(apiBaseUrl, request);
      if (run.current !== mine) return;
      if (!result.ok) {
        return fail(
          result.reason === 'unavailable'
            ? t('common.realtime.languageUnavailable')
            : result.reason === 'rateLimited'
              ? t('extension.settings.voicePreviewWait')
              : t('extension.settings.voicePreviewFailed'),
        );
      }

      const sample = new Audio(
        `data:${result.audio.audioMimeType};base64,${result.audio.audioBase64}`,
      );
      sample.volume = clampVolume(volume);
      sample.onended = () => {
        if (run.current !== mine) return;
        audio.current = null;
        setState(IDLE);
      };
      sample.onerror = () => fail(t('extension.settings.voicePreviewFailed'));
      audio.current = sample;
      setState({ language, phase: 'playing', failure: null });
      // A refused play (an undecodable sample, autoplay rules) is a failure the
      // reader is told about, not a button stuck on Stop.
      await sample.play().catch(() => fail(t('extension.settings.voicePreviewFailed')));
    },
    [apiBaseUrl, release],
  );

  /** Follow the volume slider while that language's sample is playing. */
  const setVolume = useCallback(
    (language: LanguageCode, volume: number) => {
      if (audio.current && state.language === language) audio.current.volume = clampVolume(volume);
    },
    [state.language],
  );

  return { state, play, stop, setVolume };
}

export type VoicePreview = ReturnType<typeof useVoicePreview>;
