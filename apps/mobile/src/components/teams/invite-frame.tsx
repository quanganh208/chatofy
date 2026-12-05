/**
 * The frame of the invite screen: a close control, the lotus and the heading, then
 * whatever the invite says. Web's `/invite` always has a way out (the brand in its
 * header goes home); here the close control is that way out, in every state — the
 * preview, a spinner, a load error and every outcome.
 *
 * The invite can be the only screen on the stack: a link that cold-started the app,
 * or the sign-in it sent the reader through. There Close, and Android's back, go to
 * Home instead of closing the app; over the tabs they simply go back.
 */

import { useEffect, type ReactNode } from 'react';
import { BackHandler, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { HOME_PATH } from '@/auth/route-guard';
import { BrandMark } from '@/components/brand/brand-mark';
import { HeaderAction } from '@/components/ui/header-action';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';

const FILL = { flex: 1 } as const;

export function InviteFrame({ children }: { children: ReactNode }) {
  const t = useT();
  const router = useRouter();
  const leave = () => (router.canGoBack() ? router.back() : router.replace(HOME_PATH));

  // Android's back on a lone invite would close the app; it goes Home instead.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (router.canGoBack()) return false;
      router.replace(HOME_PATH);
      return true;
    });
    return () => sub.remove();
  }, [router]);

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView style={FILL}>
        <View className="flex-row justify-end px-2">
          <HeaderAction icon={X} label={t('web.chrome.close')} onPress={leave} />
        </View>
        <ScrollView contentContainerClassName="grow gap-8 px-4 pb-8">
          <View className="items-center gap-4">
            <BrandMark size={48} />
            <Text accessibilityRole="header" className="text-lg font-semibold">
              {t('web.invite.heading')}
            </Text>
          </View>
          {children}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
