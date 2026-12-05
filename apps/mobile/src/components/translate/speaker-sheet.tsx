/**
 * The speaker chip's two faces, in a sheet: picking who said this block (a person,
 * Nobody, or a new person), and — once somebody exists — renaming or removing people.
 * Web's picker and manager, the same words and the same rules.
 *
 * A choice writes every turn of the block, as web does: attribution is per turn, and
 * labelling only one would split the block the reader just labelled.
 *
 * Removal is refused while a turn still names somebody and says so; a blank name is
 * held while it is typed and snaps back to the stored one when the field is left.
 * Names live for this conversation only.
 */

import { useState } from 'react';
import { View } from 'react-native';
import { MAX_SPEAKERS, canRemoveSpeaker, type SessionSpeaker } from '@chatofy/realtime-client';
import type { AttributionsBySession } from '@chatofy/realtime-client';
import { HISTORY_LIMITS } from '@chatofy/types';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import type { SessionSpeakerActions } from '@/translate/speaker-actions';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { GhostButton } from '@/ui/components/ghost-button';
import { ListRow } from '@/ui/components/list-row';
import { TextField } from '@/ui/components/text-field';

export interface SpeakerTarget {
  sessionIds: string[];
  speakerId: string | null;
}

interface SpeakerSheetProps {
  target: SpeakerTarget | null;
  speakers: readonly SessionSpeaker[];
  attributions: AttributionsBySession;
  actions: SessionSpeakerActions;
  onClose: () => void;
}

function SpeakerNameField({
  speaker,
  onRename,
}: {
  speaker: SessionSpeaker;
  onRename: (label: string) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(speaker.label);
  // A stored name that changed from elsewhere is what to show; adjusted during render.
  const [seen, setSeen] = useState(speaker.label);
  if (seen !== speaker.label) {
    setSeen(speaker.label);
    setDraft(speaker.label);
  }
  return (
    <TextField
      label={t('web.translate.speakerNameFor', { name: speaker.label })}
      value={draft}
      maxLength={HISTORY_LIMITS.MAX_SPEAKER_LABEL_CHARS}
      onChangeText={(next) => {
        setDraft(next);
        if (next.trim()) onRename(next);
      }}
      onBlur={() => setDraft(speaker.label)}
      autoCapitalize="words"
    />
  );
}

export function SpeakerSheet({
  target,
  speakers,
  attributions,
  actions,
  onClose,
}: SpeakerSheetProps) {
  const t = useT();
  const [managing, setManaging] = useState(false);
  const full = speakers.length >= MAX_SPEAKERS;
  const addLabel = full
    ? t('web.translate.speakerLimit', { max: MAX_SPEAKERS })
    : t('web.translate.speakerAdd');

  const close = () => {
    setManaging(false);
    onClose();
  };
  const choose = (apply: (sessionId: string) => void) => {
    target?.sessionIds.forEach(apply);
    close();
  };

  return (
    <BottomSheet
      visible={target !== null}
      title={managing ? t('web.translate.speakerManage') : t('web.translate.speakerAsk')}
      closeLabel={managing ? t('web.translate.speakerManageDone') : t('web.chrome.close')}
      onClose={managing ? () => setManaging(false) : close}
      onDismiss={() => setManaging(false)}
    >
      {managing ? (
        <View className="gap-6 pt-2">
          {speakers.map((speaker) => {
            const removable = canRemoveSpeaker(attributions, speaker.id);
            return (
              <View key={speaker.id} className="gap-2">
                <SpeakerNameField
                  speaker={speaker}
                  onRename={(label) => actions.renameSpeaker(speaker.id, label)}
                />
                <GhostButton
                  variant="outline"
                  destructive
                  disabled={!removable}
                  label={t('web.translate.speakerRemove', { name: speaker.label })}
                  onPress={() => actions.removeSpeaker(speaker.id)}
                />
                {removable ? null : (
                  <Text className="text-sm text-muted-foreground">
                    {t('web.translate.speakerRemoveBlocked', { name: speaker.label })}
                  </Text>
                )}
              </View>
            );
          })}
          <GhostButton
            variant="outline"
            disabled={full}
            label={addLabel}
            onPress={actions.addSpeaker}
          />
        </View>
      ) : (
        <View className="pt-2">
          {speakers.map((speaker) => (
            <ListRow
              key={speaker.id}
              title={speaker.label}
              selected={target?.speakerId === speaker.id}
              onPress={() => choose((sessionId) => actions.attributeTurn(sessionId, speaker.id))}
            />
          ))}
          <ListRow
            title={t('web.translate.speakerNobody')}
            onPress={() => choose(actions.unattributeTurn)}
          />
          {/* As web: adding a person closes the picker; the new name is chosen next. */}
          <ListRow
            title={addLabel}
            {...(full
              ? {}
              : {
                  onPress: () => {
                    actions.addSpeaker();
                    close();
                  },
                })}
          />
          {speakers.length > 0 ? (
            <ListRow title={t('web.translate.speakerManage')} onPress={() => setManaging(true)} />
          ) : null}
        </View>
      )}
    </BottomSheet>
  );
}
