/**
 * A sheet that rises from the bottom edge: the phone's shape for a short task or a
 * choice, where web would open a dialog or a popover. It is the screen's elevated
 * surface (`lg`), over a scrim that dims in both themes.
 *
 * A grab handle says it can be dismissed; a tap on the scrim, the system back
 * gesture and the close button all close it. Its content scrolls inside it, so a
 * long list never pushes the title off screen.
 */

import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { scrim, useElevation } from '@/ui/elevation';

interface BottomSheetProps {
  visible: boolean;
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}

const FILL = { flex: 1 } as const;

export function BottomSheet({ visible, title, closeLabel, onClose, children }: BottomSheetProps) {
  const lift = useElevation('lg');
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable style={[FILL, scrim]} onPress={onClose} accessibilityLabel={closeLabel} />
      <View style={lift} className="max-h-[80%] rounded-t-lg bg-card">
        <SafeAreaView edges={['bottom']}>
          <View className="items-center pt-2">
            <View className="h-1 w-10 rounded-full bg-border-strong" />
          </View>
          <View className="flex-row items-center justify-between gap-2 pl-6 pr-2 pt-2">
            <Text variant="h3" className="flex-1" accessibilityRole="header">
              {title}
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
              className="h-12 w-12 items-center justify-center rounded-full active:bg-muted"
            >
              <Icon as={X} className="text-muted-foreground" />
            </Pressable>
          </View>
          <ScrollView contentContainerClassName="gap-2 px-6 pb-6 pt-2">{children}</ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
