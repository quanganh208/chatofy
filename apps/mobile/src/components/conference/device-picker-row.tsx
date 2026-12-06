/**
 * One device setting on the pre-join screen — "Microphone" or "Camera" and the one
 * in use — as web's pre-join select. On a phone the choice opens as a sheet of rows,
 * "System default" first, then each device the platform reports.
 *
 * Without `onPick` the row is a readout: the platform routes that device itself and
 * the app cannot choose it (react-native-webrtc ignores a microphone's device id on
 * both Android and iOS; a wired or Bluetooth headset takes over on its own).
 */

import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import type { Translate } from '@chatofy/i18n';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import type { MediaDeviceEntry } from '@/conference/pre-join-choice';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { ListRow } from '@/ui/components/list-row';

interface DevicePickerRowProps {
  t: Translate;
  label: string;
  devices: MediaDeviceEntry[];
  /** The picked device; undefined is the system default. */
  value?: string;
  onPick?: (deviceId: string | undefined) => void;
}

export function DevicePickerRow({ t, label, devices, value, onPick }: DevicePickerRowProps) {
  const [open, setOpen] = useState(false);
  const nameOf = (device: MediaDeviceEntry, index: number) =>
    device.label || `${label} ${index + 1}`;
  const pickedIndex = devices.findIndex((device) => device.deviceId === value);
  const shown =
    pickedIndex >= 0
      ? nameOf(devices[pickedIndex]!, pickedIndex)
      : t('web.conference.defaultDevice');

  const choose = (deviceId: string | undefined) => {
    setOpen(false);
    onPick?.(deviceId);
  };

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={!onPick}
        accessibilityRole={onPick ? 'button' : undefined}
        accessibilityLabel={`${label}, ${shown}`}
        className="min-h-12 flex-row items-center gap-4 py-2 active:bg-muted"
      >
        <Text className="text-base font-medium">{label}</Text>
        <View className="flex-1 flex-row items-center justify-end gap-2">
          <Text className="shrink text-right text-base text-prose" numberOfLines={1}>
            {shown}
          </Text>
          {onPick ? <Icon as={ChevronDown} size={18} className="text-muted-foreground" /> : null}
        </View>
      </Pressable>
      {onPick ? (
        <BottomSheet
          visible={open}
          title={label}
          closeLabel={t('web.chrome.close')}
          onClose={() => setOpen(false)}
        >
          <ListRow
            title={t('web.conference.defaultDevice')}
            selected={pickedIndex < 0}
            onPress={() => choose(undefined)}
          />
          {devices.map((device, index) => (
            <ListRow
              key={device.deviceId}
              title={nameOf(device, index)}
              selected={index === pickedIndex}
              onPress={() => choose(device.deviceId)}
            />
          ))}
        </BottomSheet>
      ) : null}
    </>
  );
}
