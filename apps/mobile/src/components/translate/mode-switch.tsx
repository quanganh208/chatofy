/**
 * Web's two translate pages as one segmented control: one-way declares the source (or
 * auto-detects it), two-way identifies each turn. Locked while a conversation runs,
 * because the mode is stamped into it at start.
 */

import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useT } from '@/i18n/locale-provider';
import { selectionTick } from '@/native/optional-native';
import type { ConversationMode } from '@/translate/translate-mode';

const MODES: ConversationMode[] = ['one-way', 'two-way'];
const MODE_LABEL = {
  'one-way': 'web.translate.modeOneWay',
  'two-way': 'web.translate.modeTwoWay',
} as const;

interface Props {
  mode: ConversationMode;
  locked: boolean;
  onChange: (mode: ConversationMode) => void;
}

export function ModeSwitch({ mode, locked, onChange }: Props) {
  const t = useT();
  return (
    <ToggleGroup
      type="single"
      value={mode}
      disabled={locked}
      // Tapping the selected segment deselects it in the primitive; a mode is never
      // "none", so that tap changes nothing.
      onValueChange={(value) => {
        const next = MODES.find((m) => m === value);
        if (next && next !== mode) {
          selectionTick();
          onChange(next);
        }
      }}
      accessibilityLabel={t('mobile.translate.modeLabel')}
    >
      {MODES.map((m) => (
        <ToggleGroupItem key={m} value={m} accessibilityLabel={t(MODE_LABEL[m])}>
          <Text>{t(MODE_LABEL[m])}</Text>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
