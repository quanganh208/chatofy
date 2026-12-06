/**
 * Meeting minutes on the page ground: the generate action, then the summary, key
 * points, decisions and action items, each group opened by a hairline as web's
 * minutes panel divides them. Shared by a saved conversation and a meeting's end
 * screen; only the words for "nothing yet" and "working" differ between them.
 *
 * Generate is the accent while there are no minutes — it is what the reader came for —
 * unless the host passes `emphasis="quiet"` because the screen already spends its accent
 * on something else, as web's panel does on `/translate`. Once minutes exist, Copy puts
 * them on the clipboard as web's Markdown, Share hands the same text on, and
 * Regenerate drops to a link: the minutes are now the point.
 */

import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Share, View } from 'react-native';
import type { MessageKey } from '@chatofy/i18n';
import type { MinutesContent } from '@chatofy/types';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { minutesMarkdown } from '@/minutes/minutes-markdown';
import { copyText } from '@/native/optional-native';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';

interface MinutesPanelProps {
  minutes: MinutesContent | null;
  generating: boolean;
  failed: boolean;
  /** False when nothing was said, so there is nothing to summarise. */
  canGenerate: boolean;
  onGenerate: () => void;
  emptyText: string;
  generatingText: string;
  /** The title of the share sheet: the conversation or meeting. */
  title: string;
  /**
   * Whether Generate is this screen's action (`accent`, the default) or a second one
   * on a screen that already has one (`quiet`: drawn outline).
   */
  emphasis?: 'accent' | 'quiet';
}

export function MinutesPanel({
  minutes,
  generating,
  failed,
  canGenerate,
  onGenerate,
  emptyText,
  generatingText,
  title,
  emphasis = 'accent',
}: MinutesPanelProps) {
  const t = useT();
  const ready = minutes?.status === 'ready' ? minutes : null;
  const [copied, setCopied] = useState<boolean | null>(null);

  // Nothing to summarise: web still shows Generate, disabled, beside the reason.
  if (!canGenerate) {
    return (
      <View className="gap-4">
        <Text className="text-base text-prose">{t('common.minutes.nothingSaid')}</Text>
        <GhostButton label={t('common.minutes.generate')} disabled onPress={onGenerate} />
      </View>
    );
  }

  return (
    <View className="gap-4">
      {generating ? (
        <View className="flex-row items-center gap-2">
          <ActivityIndicator className="text-muted-foreground" />
          <Text className="text-base text-prose" accessibilityLiveRegion="polite">
            {generatingText}
          </Text>
        </View>
      ) : failed ? (
        <InlineNotice tone="error" message={t('common.minutes.failed')} />
      ) : !ready ? (
        <Text className="text-base text-prose">{emptyText}</Text>
      ) : null}

      {ready ? (
        <View className="gap-2">
          <View className="flex-row gap-2">
            <View className="flex-1">
              <GhostButton
                label={t('web.translate.minutesCopy')}
                disabled={generating}
                onPress={() => {
                  void copyText(minutesMarkdown(ready, t)).then(setCopied);
                }}
              />
            </View>
            <View className="flex-1">
              <GhostButton
                label={t('mobile.minutes.share')}
                disabled={generating}
                onPress={() => {
                  void Share.share({ title, message: minutesMarkdown(ready, t) }).catch(
                    () => undefined,
                  );
                }}
              />
            </View>
          </View>
          {copied === null ? null : (
            <InlineNotice
              tone={copied ? 'info' : 'error'}
              message={t(
                copied ? 'web.translate.minutesCopiedToast' : 'web.translate.minutesCopyFailed',
              )}
            />
          )}
          <GhostButton
            variant="link"
            label={t('common.minutes.regenerate')}
            onPress={onGenerate}
            disabled={generating}
          />
        </View>
      ) : emphasis === 'quiet' ? (
        <GhostButton
          label={t('common.minutes.generate')}
          onPress={onGenerate}
          disabled={generating}
        />
      ) : (
        <PrimaryButton
          label={t('common.minutes.generate')}
          onPress={onGenerate}
          busy={generating}
        />
      )}

      {ready && !generating ? <MinutesContentView minutes={ready} /> : null}
    </View>
  );
}

function MinutesContentView({ minutes }: { minutes: MinutesContent }) {
  const t = useT();
  const group = (key: MessageKey, children: ReactNode) => (
    <View className="gap-2 border-t border-border pt-4">
      <Text
        accessibilityRole="header"
        className="text-xs font-semibold uppercase text-muted-foreground"
      >
        {t(key)}
      </Text>
      {children}
    </View>
  );
  // Keyed by text plus its occurrence, so two identical bullets stay distinct.
  const bullets = (items: string[]) => {
    const seen = new Map<string, number>();
    return items.map((item) => {
      const occurrence = (seen.get(item) ?? 0) + 1;
      seen.set(item, occurrence);
      return <Bullet key={`${occurrence}:${item}`}>{item}</Bullet>;
    });
  };

  return (
    <View className="gap-6">
      {group(
        'common.minutes.summary',
        <Text className="text-base leading-6">{minutes.summary}</Text>,
      )}
      {minutes.keyPoints.length > 0
        ? group('common.minutes.keyPoints', bullets(minutes.keyPoints))
        : null}
      {minutes.decisions.length > 0
        ? group('common.minutes.decisions', bullets(minutes.decisions))
        : null}
      {group(
        'common.minutes.actionItems',
        minutes.actionItems.length === 0 ? (
          <Text className="text-base text-prose">{t('common.minutes.noActionItems')}</Text>
        ) : (
          minutes.actionItems.map((item) => (
            <Bullet key={item.id}>
              {item.description}
              {item.owner || item.dueDate ? (
                <Text className="text-sm text-prose">
                  {item.owner ? `\n${t('common.minutes.owner')}: ${item.owner}` : ''}
                  {item.dueDate ? `\n${t('common.minutes.due')}: ${item.dueDate}` : ''}
                </Text>
              ) : null}
            </Bullet>
          ))
        ),
      )}
    </View>
  );
}

function Bullet({ children }: { children: ReactNode }) {
  return (
    <View className="flex-row gap-2">
      <Text className="text-base leading-6 text-muted-foreground">•</Text>
      <Text className="flex-1 text-base leading-6">{children}</Text>
    </View>
  );
}
