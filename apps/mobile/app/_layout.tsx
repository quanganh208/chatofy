// First: installs `crypto.randomUUID` before anything that pulls @chatofy/realtime-client.
import '@/polyfills/crypto-random-uuid';
// NativeWind's compiled stylesheet; every `className` resolves against it.
import '../global.css';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { lockPortrait } from '@/native/optional-native';
import { AppProviders } from '@/providers/app-providers';

// Prevent the splash screen from auto-hiding before providers mount
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync();
    lockPortrait();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppProviders>
        <Stack>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          <Stack.Screen name="(app)" options={{ headerShown: false }} />
          {/* Above the tabs, not one of them: opened from an invite link or More › Team. */}
          <Stack.Screen name="invite" options={{ headerShown: false }} />
          <Stack.Screen name="+not-found" />
        </Stack>
      </AppProviders>
    </GestureHandlerRootView>
  );
}
