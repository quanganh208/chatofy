/**
 * The meeting's chat, as a sheet: messages newest last — each already in the reader's
 * language, since the gateway translates per recipient — and a composer held above
 * the keyboard. The reader's own messages sit on the right in a muted bubble; others
 * on the left. As on web, consecutive messages from one sender share a single
 * name-and-time line (`chat-groups.ts`), and the list follows the newest message
 * unless the reader has scrolled up to read. Send is an icon button, never the accent.
 */

import { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  TextInput,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { SendHorizontal } from 'lucide-react-native';
import type { Translate } from '@chatofy/i18n';
import type { ConferenceChatMessage } from '@chatofy/types/events';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { chatClock, startsChatGroup } from '@/conference/chat-groups';
import { useLocale } from '@/i18n/locale-provider';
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

/** Within this many points of the bottom counts as "reading the newest". */
const FOLLOW_SLACK = 48;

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
  const { locale } = useLocale();
  const { height } = useWindowDimensions();
  const [draft, setDraft] = useState('');
  const canSend = draft.trim().length > 0;
  const listRef = useRef<ScrollViewInstance>(null);
  const followingRef = useRef(true);
  // The sheet is a Modal, so its list remounts at the top each time it opens: reopen
  // at the newest message, following it, whatever the reader scrolled to last time.
  useEffect(() => {
    if (visible) followingRef.current = true;
  }, [visible]);

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    onSend(text);
    setDraft('');
    // Sending is reading: back to the newest whatever the scroll position was.
    followingRef.current = true;
  };

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    followingRef.current =
      contentSize.height - contentOffset.y - layoutMeasurement.height <= FOLLOW_SLACK;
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
        <ScrollView
          ref={listRef}
          nestedScrollEnabled
          style={{ maxHeight: height * 0.5 }}
          contentContainerClassName="gap-1 py-2"
          onScroll={onScroll}
          scrollEventThrottle={100}
          // Follow the newest message, unless the reader scrolled up: a new line must
          // not pull them away from what they are reading.
          onContentSizeChange={() => {
            if (followingRef.current) listRef.current?.scrollToEnd({ animated: true });
          }}
          accessibilityLiveRegion="polite"
        >
          {messages.map((m, i) => {
            const own = m.socketId === mySocketId;
            const opens = startsChatGroup(messages, i);
            return (
              <View
                key={m.id}
                className={cn(
                  'max-w-[85%] gap-1',
                  own ? 'self-end' : 'self-start',
                  opens && i > 0 && 'mt-2',
                )}
              >
                {opens ? (
                  <Text
                    className={cn('text-sm text-muted-foreground', own && 'self-end')}
                    numberOfLines={1}
                  >
                    {own ? '' : `${m.displayName} · `}
                    {chatClock(m.sentAt, locale)}
                  </Text>
                ) : null}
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
          })}
        </ScrollView>
      )}
    </BottomSheet>
  );
}
