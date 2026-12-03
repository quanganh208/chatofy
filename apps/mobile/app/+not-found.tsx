/**
 * A link into the app that names no screen — an old link, or a typo in a deep link.
 * The lotus, what happened in the interface language, and the way home.
 */

import { View } from 'react-native';
import { Stack, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandMark } from '@/components/brand/brand-mark';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { PrimaryButton } from '@/ui/components/primary-button';

const FILL = { flex: 1 } as const;

export default function NotFoundScreen() {
  const t = useT();
  const router = useRouter();
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView style={FILL}>
        <View className="flex-1 items-center justify-center gap-4 px-6">
          <BrandMark size={56} />
          <Text accessibilityRole="header" className="text-center text-lg font-semibold">
            {t('web.error.notFound')}
          </Text>
          <Text className="text-center text-base text-prose">{t('web.error.notFoundBody')}</Text>
          <View className="w-full pt-2">
            <PrimaryButton
              label={t('web.error.goToStart')}
              onPress={() => router.replace('/' as Href)}
            />
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
