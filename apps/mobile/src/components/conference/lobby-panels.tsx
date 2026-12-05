/**
 * The action at the foot of each lobby part. Starting a meeting is one button;
 * joining one takes its code or link — with web's join-dialog hint under the field —
 * or a QR scan. Each part's own button is the screen's one accent while that part is
 * shown — two components, so each state draws exactly one.
 */

import { View } from 'react-native';
import { QrCode } from 'lucide-react-native';
import type { Translate } from '@chatofy/i18n';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';
import { TextField } from '@/ui/components/text-field';

export function LobbyCreatePanel({
  t,
  error,
  creating,
  onCreate,
}: {
  t: Translate;
  error: string | undefined;
  creating: boolean;
  /** Also the retry after a failed create: the notice stays until it is pressed. */
  onCreate: () => void;
}) {
  return (
    <View className="gap-4">
      {error ? <InlineNotice tone="error" message={error} /> : null}
      <PrimaryButton
        label={creating ? t('common.conference.creating') : t('web.conference.newMeeting')}
        disabled={creating}
        onPress={onCreate}
      />
    </View>
  );
}

export function LobbyJoinPanel({
  t,
  error,
  code,
  onCode,
  disabled,
  onJoin,
  onScan,
}: {
  t: Translate;
  error: string | undefined;
  code: string;
  onCode: (text: string) => void;
  /** A meeting is being created, and is about to open. */
  disabled: boolean;
  onJoin: () => void;
  onScan: () => void;
}) {
  const ready = !disabled && code.trim().length > 0;
  return (
    <View className="gap-4">
      <View className="gap-2">
        <TextField
          label={t('web.conference.codeOrLink')}
          value={code}
          onChangeText={onCode}
          placeholder={t('web.conference.codeOrLinkPlaceholder')}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={() => ready && onJoin()}
        />
        <Text className="text-sm text-muted-foreground">{t('web.conference.joinDialogHint')}</Text>
      </View>
      {error ? <InlineNotice tone="error" message={error} /> : null}
      <PrimaryButton label={t('web.conference.joinAction')} disabled={!ready} onPress={onJoin} />
      <View className="flex-row items-center justify-center gap-2">
        <Icon as={QrCode} size={18} className="text-muted-foreground" />
        <GhostButton
          variant="link"
          label={t('mobile.conference.scanQr')}
          disabled={disabled}
          onPress={onScan}
        />
      </View>
    </View>
  );
}
