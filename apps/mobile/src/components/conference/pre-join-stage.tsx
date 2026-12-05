/**
 * The room's pre-join screen — web's `PreJoinStage` and `PreJoinPanel` in one phone
 * column: see yourself, hear yourself, say who you are, then join. Shown whenever a
 * room opens, from the lobby or straight from a link.
 *
 * The preview and its meter first, then "Ready to join?" over the settings as rows
 * divided by hairlines — name, language, microphone, camera, translated voice — and
 * Join now, the screen's one accent. The name comes from the account; the language is
 * the one last joined with (an account preference, saved back on join); the voice is
 * the account's, edited in place.
 *
 * Holding this screen's media until join is what makes the release explicit: the
 * preview camera and the meter's recorder are let go before the call opens its own.
 */

import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MAX_CONFERENCE_DISPLAY_NAME_CHARS } from '@chatofy/types/events';
import type { LanguageCode } from '@chatofy/types';
import { Text } from '@/components/ui/text';
import { forgetActiveCall } from '@/conference/active-call';
import {
  canJoinMeeting,
  meetingLanguage,
  meetingLanguageToSave,
  type PreJoinChoice,
} from '@/conference/pre-join-choice';
import { useMicProcessingReader } from '@/conference/use-mic-processing-reader';
import { usePreJoinMedia } from '@/conference/use-pre-join-media';
import { useT } from '@/i18n/locale-provider';
import { updateAccountPreferences, useAccountPreferences } from '@/preferences/account-preferences';
import { useAuth } from '@/providers/auth-provider';
import { useTranslateSettings } from '@/translate/use-translate-settings';
import { PrimaryButton } from '@/ui/components/primary-button';
import { TextField } from '@/ui/components/text-field';
import { DevicePickerRow } from './device-picker-row';
import { LanguagePicker } from './language-picker';
import { MeetingVoiceControls } from './meeting-voice-controls';
import { PreJoinPreview } from './pre-join-preview';

const FILL = { flex: 1 } as const;
const ROW = 'border-b border-border py-4';

export function PreJoinStage({ onJoin }: { onJoin: (choice: PreJoinChoice) => void }) {
  const t = useT();
  const { session } = useAuth();
  const account = useAccountPreferences();
  const { settings, loaded } = useTranslateSettings();

  // The meter's recorder opens with the processing chosen in Settings.
  const media = usePreJoinMedia(useMicProcessingReader());

  // What the person typed, else the account's name.
  const [typedName, setTypedName] = useState<string | null>(null);
  const name = typedName ?? session?.user.name ?? '';
  const [pickedLanguage, setPickedLanguage] = useState<LanguageCode | null>(null);
  const storedLanguage = account.preferences.conferenceLanguage;
  const language = meetingLanguage(pickedLanguage, storedLanguage, account.hydrated);
  const [joining, setJoining] = useState(false);

  // Reaching this screen is the way back into a call, so the lobby must not bounce
  // here again — otherwise Back from here returns straight to it.
  useEffect(() => {
    forgetActiveCall();
  }, []);

  const join = async () => {
    if (!canJoinMeeting(name, joining)) return;
    setJoining(true);
    const toSave = meetingLanguageToSave(language, account.hydrated ? storedLanguage : null);
    if (toSave) updateAccountPreferences({ conferenceLanguage: toSave });
    await media.release();
    onJoin({
      displayName: name.trim(),
      sourceLanguage: language,
      micOn: media.micOn,
      camOn: media.camOn,
      ...(media.camId ? { cameraId: media.camId } : {}),
    });
  };

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView edges={['top', 'left', 'right']} style={FILL}>
        <ScrollView
          contentContainerClassName="gap-6 px-4 pb-8 pt-4"
          keyboardShouldPersistTaps="handled"
        >
          <PreJoinPreview
            t={t}
            name={name}
            stream={media.stream}
            micOn={media.micOn}
            camOn={media.camOn}
            level={media.level}
            onMic={() => media.setMicOn(!media.micOn)}
            onCamera={() => media.setCamOn(!media.camOn)}
          />

          <View className="gap-4">
            <Text accessibilityRole="header" className="text-lg font-semibold">
              {t('web.conference.readyToJoin')}
            </Text>
            <View className="border-t border-border">
              <View className={ROW}>
                <TextField
                  label={t('common.conference.yourName')}
                  value={name}
                  onChangeText={setTypedName}
                  placeholder={t('common.conference.yourNamePlaceholder')}
                  autoComplete="name"
                  maxLength={MAX_CONFERENCE_DISPLAY_NAME_CHARS}
                />
              </View>
              <View className={ROW}>
                <LanguagePicker t={t} value={language} onChange={setPickedLanguage} />
              </View>
              <View className="gap-1 border-b border-border py-2">
                <DevicePickerRow
                  t={t}
                  label={t('web.conference.microphone')}
                  devices={media.mics}
                />
                {/* Said before joining, because the others pay for it: with echo
                    cancellation off they hear their own voice back. */}
                {loaded && !settings.micProcessing.echoCancellation ? (
                  <Text className="pb-2 text-sm text-muted-foreground">
                    {t('web.preferences.audio.conferenceNote')}
                  </Text>
                ) : null}
              </View>
              <View className="border-b border-border py-2">
                <DevicePickerRow
                  t={t}
                  label={t('web.conference.camera')}
                  devices={media.cams}
                  value={media.camId}
                  onPick={media.setCamId}
                />
              </View>
              <View className={ROW}>
                <MeetingVoiceControls t={t} />
              </View>
            </View>
          </View>

          <PrimaryButton
            label={joining ? t('common.conference.connecting') : t('web.conference.joinNow')}
            disabled={!canJoinMeeting(name, joining)}
            onPress={() => void join()}
          />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
