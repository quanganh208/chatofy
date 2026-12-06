/**
 * A QR code that opens the meeting — web's invite QR, as a sheet: "Join from a
 * phone", the code, a line on what to do with it, and the address. Typing a long
 * meeting address on a phone is the slow part of joining; a camera is not.
 *
 * The symbol is black on white with a four-module quiet zone whatever the theme,
 * on the `scanGround` the VietQR sheet also uses: scanners read dark on light, and
 * a dark-theme inversion would not scan on many phones. The phone's own share sheet
 * sits under it, the way a phone hands a link on.
 */

import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import type { Translate } from '@chatofy/i18n';
import { Text } from '@/components/ui/text';
import { qrMatrix } from '@/conference/qr-matrix';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { GhostButton } from '@/ui/components/ghost-button';
import { scanGround } from '@/ui/elevation';

const QUIET_ZONE = 4;
const QR_SIZE = 192;

function QrCodeSvg({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => qrMatrix(text), [text]);
  const side = size + QUIET_ZONE * 2;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width={QR_SIZE} height={QR_SIZE} viewBox={`0 0 ${side} ${side}`}>
        <Rect width={side} height={side} fill="white" />
        <Path transform={`translate(${QUIET_ZONE} ${QUIET_ZONE})`} d={path} fill="black" />
      </Svg>
    </View>
  );
}

export function InviteQrSheet({
  t,
  visible,
  url,
  onShare,
  onClose,
}: {
  t: Translate;
  visible: boolean;
  url: string;
  onShare: () => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet
      visible={visible}
      title={t('web.conference.qrTitle')}
      closeLabel={t('web.chrome.close')}
      onClose={onClose}
    >
      <View className="items-center gap-4">
        <View style={scanGround} className="rounded-md p-2">
          {visible ? <QrCodeSvg text={url} label={t('web.conference.qrLabel')} /> : null}
        </View>
        <Text className="text-center text-sm text-muted-foreground">
          {t('web.conference.qrHint')}
        </Text>
        <Text className="text-center text-sm text-muted-foreground" selectable>
          {url}
        </Text>
      </View>
      <View className="pt-4">
        <GhostButton label={t('mobile.conference.shareInvite')} onPress={onShare} />
      </View>
    </BottomSheet>
  );
}
