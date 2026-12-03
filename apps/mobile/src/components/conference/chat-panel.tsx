/**
 * The meeting's chat, as a sheet: messages newest last — each already in the reader's
 * language, since the gateway translates per recipient — and a composer held above
 * the keyboard. The reader's own messages sit on the right in a muted bubble; others
 * on the left under their name. Send is an icon button, never the accent.
 */

import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { SendHorizontal } from 'lucide-react-native';
import type { Translate } from '@chatofy/i18n';
import type { ConferenceChatMessage } from '@chatofy/types/events';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { InlineNotice } from '@/ui/components/inline-notice';
import { useFieldRecess } from '@/ui/elevation';

interface ChatPanelProps {
  t: Translate;
  visible: boolean;
  messages: ConferenceChatMessage[];
  mySocketId: string | null;
  onSend: (text: string) => void;
  onClose: () => void;
  /** Set when the gateway refused the last message this client sent. */
  notice?: 'rate-limited' | 'not-sent';
}

export function ChatPanel({
  t,
  visible,
  messages,
  mySocketId,
  onSend,
  onClose,
  notice,
}: ChatPanelProps) {
  const recess = useFieldRecess();
  const [draft, setDraft] = useState('');
  const canSend = draft.trim().length > 0;

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    onSend(text);
    setDraft('');
  };

  const composer = (
    <View className="gap-2">
      {notice ? (
        <InlineNotice
          tone="error"
          message={
            notice === 'rate-limited'
              ? t('common.conference.chatRateLimited')
              : t('common.conference.chatNotSent')
          }
        />
      ) : null}
      <View
        style={recess}
        className="min-h-12 flex-row items-center gap-2 rounded-md border border-input bg-card py-1 pl-4 pr-1"
      >
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={t('common.conference.chatPlaceholder')}
          accessibilityLabel={t('common.conference.chatPlaceholder')}
          onSubmitEditing={submit}
          returnKeyType="send"
          submitBehavior="submit"
          multiline
          textAlignVertical="center"
          // `py-2` is a spacing step; `py-3` is not one and padded nothing, so iOS set the
          // text against the bottom edge of the box.
          className="max-h-28 flex-1 py-2 font-sans text-md leading-6 text-foreground placeholder:text-muted-foreground"
        />
        <Pressable
          onPress={submit}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel={t('common.conference.chatSend')}
          accessibilityState={{ disabled: !canSend }}
          className="h-12 w-12 items-center justify-center rounded-full active:bg-muted"
        >
          <Icon
            as={SendHorizontal}
            className={canSend ? 'text-foreground' : 'text-muted-foreground'}
          />
        </Pressable>
      </View>
    </View>
  );

  return (
    <BottomSheet
      visible={visible}
      title={t('common.conference.chatTitle')}
      closeLabel={t('mobile.conference.hideChat')}
      onClose={onClose}
      footer={composer}
    >
      {messages.length === 0 ? (
        <View className="gap-1 py-4">
          <Text className="text-base">{t('common.conference.chatEmpty')}</Text>
          <Text className="text-sm text-prose">{t('web.conference.chatEmptyHint')}</Text>
        </View>
      ) : (
        messages.map((m) => {
          const own = m.socketId === mySocketId;
          return (
            <View key={m.id} className={cn('max-w-[85%] gap-1', own ? 'self-end' : 'self-start')}>
              {own ? null : (
                <Text className="text-xs font-semibold text-muted-foreground" numberOfLines={1}>
                  {m.displayName}
                </Text>
              )}
              <View
                className={cn(
                  'rounded-lg px-4 py-2',
                  own ? 'bg-muted' : 'border border-border bg-background',
                )}
              >
                <Text className="text-base leading-6">{m.text}</Text>
              </View>
            </View>
          );
        })
      )}
    </BottomSheet>
  );
}
