/**
 * Captions, full screen: the phone's answer to web's fullscreen stage and floating
 * caption window. Held out to the other person, or set down on a table, it shows only
 * the latest turn — the translation as large as the type scale goes, the words as
 * spoken under it — and lets the phone turn sideways while it is open.
 *
 * It is the screen's elevated surface while open; it closes with its own button or the
 * system back gesture, and puts the app back upright as it goes.
 */

import { useEffect } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Minimize2 } from 'lucide-react-native';
import { BrandMark } from '@/components/brand/brand-mark';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { setLandscapeAllowed } from '@/native/optional-native';
import type { TurnRow } from '@/translate/turn-display';

interface CaptionViewProps {
  visible: boolean;
  rows: TurnRow[];
  status: string;
  emptyText: string;
  onClose: () => void;
}

const FILL = { flex: 1 } as const;

export function CaptionView({ visible, rows, status, emptyText, onClose }: CaptionViewProps) {
  const t = useT();
  const latest = rows.at(-1);

  useEffect(() => {
    if (!visible) return;
    setLandscapeAllowed(true);
    return () => setLandscapeAllowed(false);
  }, [visible]);

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={onClose}
    >
      <View className="flex-1 bg-background">
        <SafeAreaView style={FILL}>
          <View className="flex-row items-center justify-between gap-2 px-4 pt-2">
            <Text className="flex-1 text-sm text-prose" accessibilityLiveRegion="polite">
              {status}
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t('web.translate.fullscreenExit')}
              className="h-12 w-12 items-center justify-center rounded-full border border-border bg-card active:bg-muted"
            >
              <Icon as={Minimize2} className="text-foreground" />
            </Pressable>
          </View>

          <View className="flex-1 justify-center gap-4 px-6 pb-6">
            {latest ? (
              <>
                {latest.translation ? (
                  <Text
                    className={cn(
                      'text-xl font-medium leading-10',
                      latest.live ? 'text-prose' : 'text-foreground',
                    )}
                    accessibilityLiveRegion="polite"
                  >
                    {latest.translation}
                  </Text>
                ) : null}
                <Text className="text-lg leading-8 text-prose">{latest.sourceText}</Text>
              </>
            ) : (
              <View className="items-center gap-4">
                <BrandMark size={56} />
                <Text className="text-center text-md text-prose">{emptyText}</Text>
              </View>
            )}
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
