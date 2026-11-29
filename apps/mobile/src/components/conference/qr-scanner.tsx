/**
 * Joining by pointing the camera at a meeting's QR code — the one web shows under
 * "Show QR code", which encodes the meeting link. The first code that names a room
 * closes the scanner and hands the id back; a code that is not a meeting says so and
 * keeps scanning.
 *
 * The camera package is loaded only when this build has its native half, so a
 * development client built before it still runs the app and says scanning needs a
 * newer build (`optionalNative`).
 */

import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { parseRoomInput } from '@/conference/parse-room-input';
import { useT } from '@/i18n/locale-provider';
import { impactTick, optionalNative } from '@/native/optional-native';
import { InlineNotice } from '@/ui/components/inline-notice';

type Camera = typeof import('expo-camera');

function loadCamera(): Camera | null {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return optionalNative<Camera>('ExpoCamera', () => require('expo-camera'));
}

const FILL = { flex: 1 } as const;

export function QrScanner({
  visible,
  onClose,
  onRoom,
}: {
  visible: boolean;
  onClose: () => void;
  onRoom: (roomId: string) => void;
}) {
  const t = useT();
  const [camera] = useState(loadCamera);
  const [permission, setPermission] = useState<'asking' | 'granted' | 'denied'>('asking');
  const [notMeeting, setNotMeeting] = useState(false);
  const handledRef = useRef(false);

  useEffect(() => {
    if (!visible || !camera) return;
    handledRef.current = false;
    let cancelled = false;
    camera.Camera.requestCameraPermissionsAsync().then(
      (answer) => !cancelled && setPermission(answer.granted ? 'granted' : 'denied'),
      () => !cancelled && setPermission('denied'),
    );
    return () => {
      cancelled = true;
    };
  }, [visible, camera]);

  const CameraView = camera?.CameraView;
  // A "not a meeting" notice belongs to this opening; the next one starts clean.
  const close = () => {
    setNotMeeting(false);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={close}
    >
      <View className="flex-1 bg-background">
        <SafeAreaView style={FILL}>
          <View className="flex-row items-center justify-between px-4 py-2">
            <Text accessibilityRole="header" className="text-lg font-semibold">
              {t('mobile.conference.scanQr')}
            </Text>
            <Pressable
              onPress={close}
              accessibilityRole="button"
              accessibilityLabel={t('web.conference.cancel')}
              className="h-12 w-12 items-center justify-center rounded-full active:bg-muted"
            >
              <Icon as={X} className="text-foreground" />
            </Pressable>
          </View>

          <View className="flex-1 gap-4 px-4 pb-6">
            {!CameraView ? (
              <InlineNotice tone="error" message={t('mobile.conference.scanUnavailable')} />
            ) : permission === 'denied' ? (
              <InlineNotice tone="error" message={t('mobile.conference.scanDenied')} />
            ) : permission === 'granted' ? (
              <View className="flex-1 overflow-hidden rounded-lg border border-border">
                <CameraView
                  style={FILL}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={({ data }) => {
                    if (handledRef.current) return;
                    const room = parseRoomInput(data);
                    if (!room) {
                      setNotMeeting(true);
                      return;
                    }
                    handledRef.current = true;
                    setNotMeeting(false);
                    impactTick();
                    onRoom(room);
                  }}
                />
              </View>
            ) : null}
            <Text className="text-center text-base text-prose">
              {t('mobile.conference.scanHint')}
            </Text>
            {notMeeting ? (
              <InlineNotice tone="error" message={t('web.conference.codeInvalid')} />
            ) : null}
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
