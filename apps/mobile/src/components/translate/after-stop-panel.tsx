/**
 * What happened, once the talking stops, as web says it below its dock: the recording
 * on its way up, a line of how the turns were attributed, and the meeting minutes.
 * Nothing here renders while a conversation runs, so the screen never shifts under a
 * sentence being read.
 *
 * Minutes need the stored conversation: until it is saved the panel says so, and when
 * nothing was stored and no retry can change that, the panel is not offered at all. A
 * stored conversation whose later edit failed keeps its minutes.
 */

import { useEffect } from 'react';
import { View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import type { AttributionStats } from '@chatofy/realtime-client';
import type { LanguageCode } from '@chatofy/types';
import { generateConversationMinutes } from '@/clients/api-client';
import { MinutesPanel } from '@/components/minutes/minutes-panel';
import { Text } from '@/components/ui/text';
import { useLocale, useT } from '@/i18n/locale-provider';

interface AfterStopPanelProps {
  conversationId: string | null;
  turnCount: number;
  stats: AttributionStats;
  saved: boolean;
  /** Nothing was stored and resending never could: no minutes to offer. */
  unstored: boolean;
  recordingUploading: boolean;
}

export function AfterStopPanel({
  conversationId,
  turnCount,
  stats,
  saved,
  unstored,
  recordingUploading,
}: AfterStopPanelProps) {
  const t = useT();
  const { locale } = useLocale();
  const generate = useMutation({
    mutationFn: (id: string) => generateConversationMinutes(id, locale as LanguageCode),
  });
  const { reset } = generate;
  // A new conversation starts with no minutes of its own.
  useEffect(() => reset(), [conversationId, reset]);

  const { suggestions } = stats;
  const reviewed = suggestions.confirmedMatching + suggestions.corrected + suggestions.unreviewed;
  if (!recordingUploading && stats.totalTurns === 0 && turnCount === 0) return null;

  return (
    <View className="gap-4">
      {recordingUploading ? (
        <Text className="text-sm text-muted-foreground" accessibilityLiveRegion="polite">
          {t('web.translate.recordingUploading')}
        </Text>
      ) : null}

      {stats.totalTurns > 0 ? (
        <Text className="text-sm text-muted-foreground">
          {t('web.translate.attributionStats', {
            total: stats.totalTurns,
            automatic: stats.automatic,
            confirmed: stats.confirmed,
            fallback: stats.fallback,
          })}
          {reviewed > 0
            ? ` · ${t('web.translate.attributionSuggestions', {
                agreed: suggestions.confirmedMatching,
                changed: suggestions.corrected,
                unreviewed: suggestions.unreviewed,
              })}`
            : ''}
        </Text>
      ) : null}

      {turnCount > 0 && !unstored ? (
        <View className="gap-2">
          {saved ? null : (
            <Text className="text-sm text-muted-foreground">
              {t('web.translate.minutesNeedsSave')}
            </Text>
          )}
          {saved && conversationId ? (
            <MinutesPanel
              emphasis="quiet"
              minutes={generate.data?.minutes ?? null}
              generating={generate.isPending}
              failed={generate.isError || generate.data?.minutes.status === 'failed'}
              canGenerate
              onGenerate={() => generate.mutate(conversationId)}
              emptyText={t('web.translate.minutesEmpty')}
              generatingText={t('web.translate.minutesGenerating')}
              title={t('common.minutes.title')}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
