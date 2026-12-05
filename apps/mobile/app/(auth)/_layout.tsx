/**
 * The signed-out screens: a plain stack with no bars, each screen drawing its own
 * frame. A screen here that throws shows web's `(auth)/error.tsx` in its place.
 */

import { View } from 'react-native';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandMark } from '@/components/brand/brand-mark';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { PrimaryButton } from '@/ui/components/primary-button';

export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}

const FILL = { flex: 1 } as const;

/**
 * A failure on one of the token-carrying screens. Nothing from the error or the
 * link is shown: these screens are opened with a mailed credential in their
 * address, and echoing either puts it in front of whoever sees the screen. The
 * copy is fixed, and the one way on is trying again.
 */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const t = useT();
  return (
    <View className="flex-1 bg-background">
      <SafeAreaView style={FILL}>
        <View className="flex-1 justify-center gap-4 px-6">
          <BrandMark size={48} />
          <Text accessibilityRole="header" variant="h1">
            {t('web.error.title')}
          </Text>
          <Text className="text-base text-prose">{t('web.error.authBody')}</Text>
          <PrimaryButton label={t('web.error.retry')} onPress={() => void retry()} />
        </View>
      </SafeAreaView>
    </View>
  );
}
