/**
 * What the conversation is doing, said in the page: the status line with the
 * microphone level while it listens, and the notices that hold while they are true —
 * a two-way start run one way, a failure, a low balance, and the save.
 *
 * A saved conversation offers a way to open it, so finishing one leads somewhere.
 */

import { Pressable, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Check } from 'lucide-react-native';
import type { ConversationStatus } from '@chatofy/realtime-client';
import type { Translate } from '@chatofy/i18n';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useLocale, useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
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
  const router = useRouter();
  const notice = identity
    ? oneWayNotice(identity.pair, identity.askedTwoWay, languageMode?.mode ?? null)
    : null;
  const listening = status === 'listening' || status === 'hearing-speech';
  const percent = Math.round(Math.min(1, Math.max(0, level)) * 100);

  return (
    <View className="gap-2">
      <View className="min-h-6 flex-row items-center gap-2">
        <View
          className={cn(
            'h-2 w-2 rounded-full',
            listening ? 'bg-speaking' : status === 'paused' ? 'bg-warning' : 'bg-border-strong',
          )}
        />
        <Text className="text-sm text-prose" accessibilityLiveRegion="polite">
          {t(statusKey(status))}
        </Text>
        {listening ? (
          <View
            className="ml-2 h-1 flex-1 overflow-hidden rounded-full bg-border"
            accessibilityLabel={t('web.translate.micLevel')}
          >
            <View className="h-1 rounded-full bg-foreground" style={{ width: `${percent}%` }} />
          </View>
        ) : null}
      </View>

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
      {save.phase === 'saved' && identity ? (
        <Pressable
          onPress={() => router.push(`/history/${encodeURIComponent(identity.id)}` as Href)}
          accessibilityRole="link"
          className="min-h-12 flex-row items-center gap-2 rounded-md border border-border bg-card px-4 active:bg-muted"
        >
          <Icon as={Check} size={16} className="text-speaking" />
          <Text className="flex-1 text-sm">{t('mobile.translate.saved')}</Text>
          <Text className="text-sm font-medium text-accent-text underline">
            {t('mobile.translate.openSaved')}
          </Text>
        </Pressable>
      ) : null}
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
