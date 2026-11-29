/**
 * The call so far, as a sheet: one line per turn, newest last, each with who spoke.
 * The call view accumulates the turns (captions in the hook are transient) and passes
 * them here; this renders what it is given.
 */

import { View } from 'react-native';
import type { Translate } from '@chatofy/i18n';
import { Text } from '@/components/ui/text';
import { BottomSheet } from '@/ui/components/bottom-sheet';

export interface TranscriptEntry {
  /** Stable key for the turn — `${speakerSocketId}:${n}` from the call view. */
  id: string;
  speaker: string;
  text: string;
}

interface TranscriptSheetProps {
  t: Translate;
  visible: boolean;
  entries: TranscriptEntry[];
  onClose: () => void;
}

export function TranscriptSheet({ t, visible, entries, onClose }: TranscriptSheetProps) {
  return (
    <BottomSheet
      visible={visible}
      title={t('common.transcript')}
      closeLabel={t('mobile.conference.hideTranscript')}
      onClose={onClose}
    >
      {entries.length === 0 ? (
        <Text className="py-4 text-base text-prose">{t('mobile.conference.transcriptEmpty')}</Text>
      ) : (
        entries.map((entry) => (
          <View key={entry.id} className="gap-1 py-2">
            <Text
              className="text-xs font-semibold uppercase text-muted-foreground"
              numberOfLines={1}
            >
              {entry.speaker}
            </Text>
            <Text className="text-base leading-6">{entry.text}</Text>
          </View>
        ))
      )}
    </BottomSheet>
  );
}
