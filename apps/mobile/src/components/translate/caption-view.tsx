/**
 * Captions, full screen: the phone's answer to web's fullscreen stage. Held out to the
 * other person, or set down on a table, it shows only the latest turn — the
 * translation large, the words as spoken under it — in the captions' own look (black
 * ground, bold, three steps up) unless the reader set it to follow the page — sized
 * by the stage's own step exactly as web scales it — and lets the phone turn sideways
 * while it is open.
 *
 * Its Display button opens the display sheet on the captions tab, inside this window
 * so the sheet stacks over it. It closes with its own button or the system back
 * gesture, and puts the app back upright as it goes. Web's floating caption window
 * has no phone counterpart.
 */

import { useEffect, type ReactNode } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Minimize2, SlidersHorizontal, type LucideIcon } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { setLandscapeAllowed } from '@/native/optional-native';
import type { ReadingFont } from '@/translate/reading-appearance';
import type { ReadingStyle } from '@/translate/reading-style';
import { fontFamilyOf } from './transcript-block-view';
import { SchemeIsland } from './scheme-island';

/** The latest thing said: a settled block's two lines, or the turn being spoken. */
export interface CaptionLine {
  translation: string;
  source: string;
  live: boolean;
}

interface CaptionViewProps {
  visible: boolean;
  line: CaptionLine | null;
  status: string;
  emptyText: string;
  reading: ReadingStyle;
  font: ReadingFont;
  onDisplay: () => void;
  onClose: () => void;
  /** The display sheet, mounted inside this window while it is open. */
  children?: ReactNode;
}

const FILL = { flex: 1 } as const;
function RoundButton({
  icon,
  label,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      {({ pressed }) => (
        <View
          className={cn(
            'h-12 w-12 items-center justify-center rounded-full border border-border',
            pressed ? 'bg-muted' : 'bg-card',
          )}
        >
          <Icon as={icon} className="text-foreground" />
        </View>
      )}
    </Pressable>
  );
}

export function CaptionView({
  visible,
  line,
  status,
  emptyText,
  reading,
  font,
  onDisplay,
  onClose,
  children,
}: CaptionViewProps) {
  const t = useT();
  const fontFamily = fontFamilyOf(font);
  const align = { textAlign: reading.textAlign } as const;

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
      <SchemeIsland
        scheme={reading.scheme}
        className="flex-1 bg-background"
        style={reading.ground ? { backgroundColor: reading.ground } : undefined}
      >
        <SafeAreaView style={FILL}>
          <View className="flex-row items-center justify-between gap-2 px-4 pt-2">
            <Text className="flex-1 text-sm text-prose" accessibilityLiveRegion="polite">
              {status}
            </Text>
            <RoundButton
              icon={SlidersHorizontal}
              label={t('web.translate.dockDisplay')}
              onPress={onDisplay}
            />
            <RoundButton
              icon={Minimize2}
              label={t('web.translate.fullscreenExit')}
              onPress={onClose}
            />
          </View>

          <View className="flex-1 justify-center gap-4 px-6 pb-6">
            {line ? (
              <>
                {line.translation ? (
                  <Text
                    className={line.live ? 'text-prose' : 'text-foreground'}
                    style={[
                      reading.target,
                      line.live ? { color: undefined } : null,
                      align,
                      { fontFamily },
                    ]}
                    accessibilityLiveRegion="polite"
                  >
                    {line.translation}
                  </Text>
                ) : null}
                {line.source ? (
                  <Text className="text-prose" style={[reading.source, align, { fontFamily }]}>
                    {line.source}
                  </Text>
                ) : null}
              </>
            ) : (
              <Text className="text-center text-md text-prose">{emptyText}</Text>
            )}
          </View>
        </SafeAreaView>
        {children}
      </SchemeIsland>
    </Modal>
  );
}
