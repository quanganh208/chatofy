/**
 * Home: where the app opens once signed in.
 *
 * It answers the two questions someone opening a translator has — "how do I start?"
 * and "where was I?" — without a scroll on a phone: a greeting with who is signed in,
 * the ways in (translate one way or two ways, meet, read past conversations), and the latest three
 * conversations with a way to all of them.
 *
 * It spends no accent and no elevated surface: everything here leads somewhere, and
 * the one filled action belongs to the screen it leads to.
 */

import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Library, MessagesSquare, Mic, Video } from 'lucide-react-native';
import { getMe, listConversations } from '@/clients/api-client';
import { AccountAvatar } from '@/components/account/account-avatar';
import { CreditLine } from '@/components/home/credit-line';
import { WorkspaceSwitcher } from '@/components/teams/workspace-switcher';
import { EntryList } from '@/components/home/entry-list';
import { HomeSection } from '@/components/home/home-section';
import { Text } from '@/components/ui/text';
import { describeConversation } from '@/history/describe-conversation';
import { titleOf } from '@/history/history-format';
import { greetingKey } from '@/home/greeting';
import { meQueryKey, useT } from '@/i18n/locale-provider';
import { useAuth } from '@/providers/auth-provider';
import { InlineNotice } from '@/ui/components/inline-notice';
import { ListRow } from '@/ui/components/list-row';

const RECENT = 3;
const FILL = { flex: 1 } as const;

export default function HomeScreen() {
  const t = useT();
  const router = useRouter();
  const { session } = useAuth();
  // Read once per visit: a greeting that changed under the reader would be noise.
  const [hour] = useState(() => new Date().getHours());

  const recent = useQuery({
    // Under `conversations`, so saving or deleting one refreshes this list too.
    queryKey: ['conversations', 'recent'],
    queryFn: () => listConversations({ limit: RECENT }),
  });
  const conversations = recent.data?.conversations ?? [];

  const me = useQuery({ queryKey: meQueryKey, queryFn: getMe, enabled: session !== null });
  const user = me.data ?? session?.user ?? null;
  const name = user?.name?.trim() || user?.email;
  const go = (href: string) => router.push(href as Href);

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView edges={['top', 'left', 'right']} style={FILL}>
        <ScrollView
          contentContainerClassName="gap-8 px-4 pb-8 pt-4"
          refreshControl={
            <RefreshControl
              refreshing={recent.isRefetching}
              onRefresh={() => void recent.refetch()}
            />
          }
        >
          <View className="flex-row items-center gap-4">
            <View className="flex-1 gap-1">
              <Text className="text-xl font-semibold" accessibilityRole="header">
                {t(greetingKey(hour))}
              </Text>
              {name ? (
                <Text className="text-base text-prose" numberOfLines={1}>
                  {name}
                </Text>
              ) : null}
            </View>
            <Pressable
              onPress={() => go('/settings/account')}
              accessibilityRole="button"
              accessibilityLabel={t('web.chrome.navAccount')}
              className="rounded-full active:opacity-80"
            >
              {user ? (
                <AccountAvatar name={user.name} email={user.email} avatarUrl={user.avatarUrl} />
              ) : null}
            </Pressable>
          </View>

          <WorkspaceSwitcher />
          <CreditLine />

          <HomeSection title={t('mobile.home.startTitle')}>
            <EntryList
              entries={[
                {
                  icon: Mic,
                  title: t('web.chrome.navTranslate'),
                  hint: t('mobile.home.oneWayHint'),
                  onPress: () => go('/translate?mode=one-way'),
                },
                {
                  icon: MessagesSquare,
                  title: t('web.chrome.navTranslateTwoWay'),
                  hint: t('mobile.home.twoWayHint'),
                  onPress: () => go('/translate?mode=two-way'),
                },
                {
                  icon: Video,
                  title: t('common.nav.meetings'),
                  hint: t('mobile.home.meetingHint'),
                  onPress: () => go('/conference'),
                },
                {
                  icon: Library,
                  title: t('web.chrome.navGroupLibrary'),
                  hint: t('mobile.home.libraryHint'),
                  onPress: () => go('/history'),
                },
              ]}
            />
          </HomeSection>

          <HomeSection
            title={t('mobile.home.recentTitle')}
            action={
              conversations.length > 0
                ? { label: t('mobile.home.seeAll'), onPress: () => go('/history') }
                : undefined
            }
          >
            {recent.isError ? (
              <InlineNotice tone="error" message={t('web.history.loadFailed')} />
            ) : recent.isSuccess && conversations.length === 0 ? (
              <Text className="text-sm text-prose">{t('mobile.home.recentEmpty')}</Text>
            ) : (
              <View>
                {conversations.map((conversation) => (
                  <ListRow
                    key={conversation.conversationId}
                    title={titleOf(conversation) ?? t('web.history.untitled')}
                    subtitle={describeConversation(t, conversation)}
                    onPress={() =>
                      go(`/history/${encodeURIComponent(conversation.conversationId)}`)
                    }
                  />
                ))}
              </View>
            )}
          </HomeSection>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
