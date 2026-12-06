/**
 * A room with nothing to retry: refused, not found, ended, disconnected, or broken —
 * what it is, what to do about it, and Back to lobby, the screen's one accent. Worded
 * as web's room states; only the permission hint points at the phone's Settings app
 * rather than a browser's site settings.
 */

import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { VideoOff } from 'lucide-react-native';
import type { MessageKey, Translate } from '@chatofy/i18n';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import type { ConferenceErrorReason } from '@/conference/conference-call-outcome';
import { PrimaryButton } from '@/ui/components/primary-button';

const FILL = { flex: 1 } as const;

/** The title and the hint under it for a dead end. */
function deadEndCopy(
  reason: ConferenceErrorReason | undefined,
  disconnected: boolean,
): { title: MessageKey; hint?: MessageKey } {
  // A room that is gone, either way, is answered the same: check the link.
  if (reason === 'room-not-found') {
    return { title: 'common.conference.roomNotFound', hint: 'web.conference.roomGoneHint' };
  }
  if (reason === 'room-ended') {
    return { title: 'common.conference.roomEnded', hint: 'web.conference.roomGoneHint' };
  }
  if (reason === 'permission-denied') {
    return {
      title: 'common.conference.permissionDenied',
      hint: 'mobile.conference.permissionDeniedHint',
    };
  }
  if (reason === 'not-authenticated') return { title: 'mobile.conference.notAuthenticated' };
  if (disconnected) {
    return { title: 'common.conference.disconnected', hint: 'common.conference.disconnectedHint' };
  }
  return { title: 'common.conference.errorGeneric' };
}

export function CallDeadEnd({
  t,
  reason,
  disconnected,
  onBackToLobby,
}: {
  t: Translate;
  reason: ConferenceErrorReason | undefined;
  disconnected: boolean;
  onBackToLobby: () => void;
}) {
  const { title, hint } = deadEndCopy(reason, disconnected);
  return (
    <View className="flex-1 bg-background">
      <SafeAreaView style={FILL}>
        <View className="flex-1 items-center justify-center gap-4 px-6">
          <Icon as={VideoOff} size={32} className="text-muted-foreground" />
          <Text accessibilityRole="header" className="text-center text-lg font-semibold">
            {t(title)}
          </Text>
          {hint ? <Text className="text-center text-base text-prose">{t(hint)}</Text> : null}
          <View className="w-full pt-2">
            <PrimaryButton label={t('common.conference.backToLobby')} onPress={onBackToLobby} />
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
