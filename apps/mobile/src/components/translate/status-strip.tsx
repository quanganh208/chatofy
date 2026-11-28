/**
 * Everything the screen has to say that is not the transcript: what the session is
 * doing, that a two-way start is running one way, an error, and whether the finished
 * conversation was saved. Lines of text on the ground, never cards.
 */

import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/text';

import type { ConversationStatus } from '@chatofy/realtime-client';
import { space, fontSize } from '@chatofy/ui';
import { useTheme } from '@/providers/theme-provider';
import type { SaveState } from '@/translate/use-save-conversation';
import {
  languageNameKey,
  oneWayNotice,
  sentenceLanguageName,
  statusKey,
} from '@/translate/status-text';
import type {
  ConversationIdentity,
  LanguageModeAnswer,
  TranslateError,
} from '@/translate/use-translate-conversation';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';

import { useLocale, useT } from '@/i18n/locale-provider';
import type { Translate } from '@chatofy/i18n';
/** The error's words; a credit amount is translated first, then filled into its sentence. */
function errorText(t: Translate, error: TranslateError): string {
  if (!error.amount) return t(error.key);
  return t(error.key, { credits: t(error.amount.key, error.amount.vars) });
}

interface StatusStripProps {
  status: ConversationStatus;
  /** Microphone level, 0..1; drawn only while the microphone is open. */
  level: number;
  error: TranslateError | null;
  identity: ConversationIdentity | null;
  languageMode: LanguageModeAnswer | null;
  save: SaveState;
  onRetrySave: () => void;
}

export function StatusStrip({
  status,
  level,
  error,
  identity,
  languageMode,
  save,
  onRetrySave,
}: StatusStripProps) {
  const t = useT();
  const { locale } = useLocale();
  const { colors } = useTheme();
  const notice = identity
    ? oneWayNotice(identity.pair, identity.askedTwoWay, languageMode?.mode ?? null)
    : null;
  const listening = status === 'listening' || status === 'hearing-speech';

  return (
    <View style={styles.box}>
      <Text
        style={[styles.status, { color: colors.textSecondary }]}
        accessibilityLiveRegion="polite"
      >
        {t(statusKey(status))}
      </Text>
      {listening ? (
        <View
          style={[styles.track, { backgroundColor: colors.border }]}
          accessibilityLabel={t('web.translate.micLevel')}
        >
          <View
            style={[
              styles.fill,
              {
                backgroundColor: colors.accent,
                width: `${Math.round(Math.min(1, Math.max(0, level)) * 100)}%`,
              },
            ]}
          />
        </View>
      ) : null}

      {notice ? (
        <InlineNotice
          message={t(notice.key, {
            from: sentenceLanguageName(locale, t(languageNameKey(notice.from))),
            to: sentenceLanguageName(locale, t(languageNameKey(notice.to))),
          })}
        />
      ) : null}

      {/* A notice (a low credit balance) informs while the run goes on; only a
          failure takes the error tone and is announced as an alert. */}
      {error ? (
        <InlineNotice tone={error.notice ? 'info' : 'error'} message={errorText(t, error)} />
      ) : null}

      {save.phase === 'saving' ? <InlineNotice message={t('web.translate.saving')} /> : null}
      {save.phase === 'failed' ? (
        <>
          <InlineNotice
            tone="error"
            message={t(
              save.failure === 'retryable'
                ? 'web.translate.saveFailedRetryable'
                : 'web.translate.saveFailedTerminal',
            )}
          />
          {save.failure === 'retryable' ? (
            <GhostButton
              variant="outline"
              label={t('web.translate.saveRetry')}
              onPress={onRetrySave}
            />
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.sm },
  status: { fontSize: fontSize.sm },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4 },
});
