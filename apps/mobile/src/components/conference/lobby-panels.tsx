/**
 * The action at the foot of each lobby part. Starting a meeting is one button;
 * joining one takes its code or link, or a QR scan. Each part's own button is the
 * screen's one accent while that part is shown — two components, so each state
 * draws exactly one.
 */

import { View } from 'react-native';
import { QrCode } from 'lucide-react-native';
import type { Translate } from '@chatofy/i18n';
import { Icon } from '@/components/ui/icon';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';
import { TextField } from '@/ui/components/text-field';

export function LobbyCreatePanel({
  t,
  error,
  creating,
  disabled,
  onCreate,
}: {
  t: Translate;
  error: string | undefined;
  creating: boolean;
  /** No name yet: a meeting needs one to show the others. */
  disabled: boolean;
  onCreate: () => void;
}) {
  return (
    <View className="gap-4">
      {error ? <InlineNotice tone="error" message={error} /> : null}
      <PrimaryButton
        label={creating ? t('common.conference.creating') : t('web.conference.newMeeting')}
        busy={creating}
        disabled={disabled}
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
  /** No name yet: a meeting needs one to show the others. */
  disabled: boolean;
  onJoin: () => void;
  onScan: () => void;
}) {
  const ready = !disabled && code.trim().length > 0;
  return (
    <View className="gap-4">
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
