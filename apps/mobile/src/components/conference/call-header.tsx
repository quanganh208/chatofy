/**
 * The call's top bar, as web's room header: the meeting code, then the ways to invite
 * — the QR code, Copy invite link (which says "Link copied" for a moment) — and the
 * participants, with their count. The language this person speaks sits beside the
 * code as a readout, since it is fixed at join.
 *
 * Icon buttons on a phone, each named for a screen reader, as web's header is below
 * `sm`. The share sheet lives in the QR sheet, beside the code it would also hand on.
 */

import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Link as LinkIcon, QrCode, Users } from 'lucide-react-native';
import type { Translate } from '@chatofy/i18n';
import type { LanguageCode } from '@chatofy/types';
import { HeaderAction } from '@/components/ui/header-action';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { copyText } from '@/native/optional-native';
import { languageNameKey } from '@/translate/status-text';

/** How long "Link copied" stays, as on web. */
const COPIED_MS = 2000;

interface CallHeaderProps {
  t: Translate;
  roomId: string;
  inviteUrl: string;
  language: LanguageCode;
  participantCount: number;
  onShowQr: () => void;
  onShowRoster: () => void;
}

export function CallHeader({
  t,
  roomId,
  inviteUrl,
  language,
  participantCount,
  onShowQr,
  onShowRoster,
}: CallHeaderProps) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const copyInviteLink = () => {
    // A refused clipboard says nothing: the code stays on screen to read out.
    void copyText(inviteUrl).then((ok) => ok && setCopied(true));
  };

  return (
    <View className="border-b border-border">
      <View className="flex-row items-center gap-1 py-1 pl-4 pr-2">
        <View className="flex-1 gap-1">
          <Text className="text-xs font-semibold uppercase text-muted-foreground">
            {t('web.conference.meetingCode')}
          </Text>
          <Text className="text-sm font-medium" numberOfLines={1} selectable>
            {roomId}
          </Text>
        </View>
        <View className="rounded-full border border-border px-2 py-1">
          <Text className="text-xs font-medium text-prose">{t(languageNameKey(language))}</Text>
        </View>
        <HeaderAction icon={QrCode} label={t('web.conference.showQr')} onPress={onShowQr} />
        <HeaderAction
          icon={LinkIcon}
          label={t('web.conference.copyInviteLink')}
          onPress={copyInviteLink}
        />
        <Pressable
          onPress={onShowRoster}
          accessibilityRole="button"
          accessibilityLabel={t('web.conference.showRoster')}
          hitSlop={4}
          className="h-12 w-12 items-center justify-center rounded-full active:bg-muted"
        >
          <Icon as={Users} className="text-foreground" />
          {participantCount > 1 ? (
            <View className="absolute right-0 top-1 h-5 min-w-5 items-center justify-center rounded-full border border-border bg-background px-1">
              <Text className="text-xs font-semibold">{participantCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>
      {copied ? (
        <Text className="px-4 pb-2 text-sm text-muted-foreground" accessibilityLiveRegion="polite">
          {t('web.conference.inviteLinkCopied')}
        </Text>
      ) : null}
    </View>
  );
}
