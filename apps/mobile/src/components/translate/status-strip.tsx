/**
 * What the conversation is doing, said in the page: the readouts, then the notices
 * that hold while they are true — a two-way start run one way, the microphone held
 * while a translation plays, a failure or a low balance, and a save or a recording
 * that did not store. Web says these in toasts and banners; a phone says them inline.
 *
 * A save that worked says nothing, as on web: the conversation simply is in History.
 */

import { View } from 'react-native';
import type { ConversationStatus, PauseInterval } from '@chatofy/realtime-client';
import type { Translate } from '@chatofy/i18n';
import { useLocale, useT } from '@/i18n/locale-provider';
import type {
  ConversationIdentity,
  LanguageModeAnswer,
  TranslateError,
} from '@/translate/conversation-identity';
import type { LevelStore } from '@/translate/level-store';
import { saveFailureKey, type SaveFailure } from '@/translate/save-conversation';
import { languageNameKey, oneWayNotice, sentenceLanguageName } from '@/translate/status-text';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { SessionReadouts } from './session-readouts';

/** The error's words; a credit amount is translated first, then filled into its sentence. */
function errorText(t: Translate, error: TranslateError): string {
  if (!error.amount) return t(error.key);
  return t(error.key, { credits: t(error.amount.key, error.amount.vars) });
}

/** A failure with its retry when resending could ever work. */
function FailureNotice({
  message,
  retryable,
  onRetry,
}: {
  message: string;
  retryable: boolean;
  onRetry: () => void;
}) {
  const t = useT();
  return (
    <View className="gap-2">
      <InlineNotice tone="error" message={message} />
      {retryable ? (
        <GhostButton variant="outline" label={t('web.translate.saveRetry')} onPress={onRetry} />
      ) : null}
    </View>
  );
}

interface StatusStripProps {
  status: ConversationStatus;
  /** Microphone level, 0..1; drawn while a conversation is open. */
  levels: LevelStore;
  pauses: readonly PauseInterval[];
  micPaused: boolean;
  error: TranslateError | null;
  identity: ConversationIdentity | null;
  languageMode: LanguageModeAnswer | null;
  save: { saved: boolean; failure: SaveFailure | null; retry: () => void };
  recording: { failure: SaveFailure | null; retry: () => void };
}

export function StatusStrip({
  status,
  levels,
  pauses,
  micPaused,
  error,
  identity,
  languageMode,
  save,
  recording,
}: StatusStripProps) {
  const t = useT();
  const { locale } = useLocale();
  const notice = identity
    ? oneWayNotice(identity.pair, identity.askedTwoWay, languageMode?.mode ?? null)
    : null;

  return (
    <View className="gap-2">
      <SessionReadouts
        status={status}
        levels={levels}
        startedAt={status === 'idle' ? null : (identity?.startedAt ?? null)}
        pauses={pauses}
      />

      {notice ? (
        <InlineNotice
          message={t(notice.key, {
            from: sentenceLanguageName(locale, t(languageNameKey(notice.from))),
            to: sentenceLanguageName(locale, t(languageNameKey(notice.to))),
          })}
        />
      ) : null}

      {micPaused && status !== 'idle' ? (
        <InlineNotice message={t('web.translate.micPausedDuringPlayback')} />
      ) : null}

      {/* A notice (a low credit balance) informs while the run goes on; only a
          failure takes the error tone and is announced as an alert. */}
      {error ? (
        <InlineNotice tone={error.notice ? 'info' : 'error'} message={errorText(t, error)} />
      ) : null}

      {save.failure ? (
        <FailureNotice
          message={t(saveFailureKey(save.failure, save.saved))}
          retryable={save.failure === 'retryable'}
          onRetry={save.retry}
        />
      ) : null}

      {recording.failure ? (
        <FailureNotice
          message={t(
            recording.failure === 'retryable'
              ? 'web.translate.recordingFailedRetryable'
              : 'web.translate.recordingFailedTerminal',
          )}
          retryable={recording.failure === 'retryable'}
          onRetry={recording.retry}
        />
      ) : null}
    </View>
  );
}
