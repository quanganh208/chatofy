/**
 * The first screen of a cold start: the lotus on the page ground while the stored
 * session is read, then straight to Home for a session or to sign-in without one.
 * Nothing is judged until SecureStore answers, so nobody sees sign-in flash by.
 */

import { ActivityIndicator, View } from 'react-native';
import { Redirect, type Href } from 'expo-router';
import { entryRedirect } from '@/auth/route-guard';
import { BrandMark } from '@/components/brand/brand-mark';
import { useAuth } from '@/providers/auth-provider';

export default function EntryScreen() {
  const { session, isLoading } = useAuth();
  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center gap-6 bg-background">
        <BrandMark size={72} />
        <ActivityIndicator className="text-muted-foreground" />
      </View>
    );
  }
  return <Redirect href={entryRedirect(session !== null) as Href} />;
}
