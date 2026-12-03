/**
 * Translation: how a conversation starts — the languages, the AI Context, reading the
 * translation aloud and in which voice, and what the phone does to the microphone.
 * Web's Translation tab, on the phone. Every change is saved at once and applies
 * from the next conversation, never to one already running.
 *
 * The languages are the same bar the Translate screen shows, in the mode last used
 * there. The microphone's three treatments move together: the platform offers its
 * voice processing as one switch, so the other two are shown, locked, beside it.
 */

import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { AUTO_DETECT, type LanguageCode } from '@chatofy/types';
import { useAiContextChoice } from '@/ai-context/use-ai-context-choice';
import { ContextChoiceSheet } from '@/components/ai-context/context-choice-sheet';
import { MenuRow } from '@/components/settings/menu-row';
import { SettingsGroup, SettingsRow } from '@/components/settings/settings-group';
import { LanguageBar } from '@/components/translate/language-bar';
import { VoiceSheet } from '@/components/translate/voice-sheet';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { readRememberedMode } from '@/translate/remembered-mode';
import { asksTwoWay, pairForMode } from '@/translate/translate-mode';
import { withVoiceGender } from '@/translate/translate-settings';
import { useTranslateSettings } from '@/translate/use-translate-settings';
import { Sparkles, AudioLines } from 'lucide-react-native';

export default function TranslationSettingsScreen() {
  const t = useT();
  const { settings, loaded, update } = useTranslateSettings();
  const aiContext = useAiContextChoice();
  const [mode] = useState(readRememberedMode);
  const [contextOpen, setContextOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const pair = pairForMode(settings.pair, mode);
  const spoken: LanguageCode[] =
    asksTwoWay(pair, mode) && pair.source !== AUTO_DETECT
      ? [pair.source, pair.target]
      : [pair.target];
  const processing = settings.micProcessing.echoCancellation;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="flex-1 bg-background"
      contentContainerClassName="gap-8 px-4 pb-8 pt-4"
    >
      <View className="gap-2">
        <Text
          accessibilityRole="header"
          className="px-1 text-xs font-semibold uppercase text-muted-foreground"
        >
          {t('web.settings.groupLanguages')}
        </Text>
        <LanguageBar
          pair={pair}
          mode={mode}
          locked={!loaded}
          onChange={(next) => update((current) => ({ ...current, pair: next }))}
        />
      </View>

      <SettingsGroup title={t('web.settings.groupDefaultContext')}>
        <MenuRow
          icon={Sparkles}
          title={aiContext.chosen?.name ?? t('web.translate.contextNone')}
          description={aiContext.chosen?.topic ?? undefined}
          onPress={() => setContextOpen(true)}
          last
        />
      </SettingsGroup>

      <SettingsGroup title={t('web.settings.groupVoice')}>
        <SettingsRow>
          <Switch
            label={t('web.translate.speakTranslation')}
            value={settings.speak}
            disabled={!loaded}
            onValueChange={(speak) => update((current) => ({ ...current, speak }))}
          />
        </SettingsRow>
        <MenuRow
          icon={AudioLines}
          title={t('web.translate.voiceSettings')}
          onPress={() => setVoiceOpen(true)}
          last
        />
      </SettingsGroup>

      <SettingsGroup
        title={t('web.settings.groupMicrophone')}
        footer={t('common.audio.recommendation')}
      >
        <SettingsRow>
          {/* Disabled until the stored value is read, so a tap cannot save over it. */}
          <Switch
            label={t('common.audio.echoCancellation')}
            description={t('mobile.settings.audio.voiceProcessingHint')}
            value={processing}
            disabled={!loaded}
            onValueChange={(on) =>
              update((current) => ({
                ...current,
                micProcessing: { echoCancellation: on, noiseSuppression: on, autoGainControl: on },
              }))
            }
          />
        </SettingsRow>
        {(['common.audio.noiseSuppression', 'common.audio.autoGainControl'] as const).map(
          (key, index) => (
            <SettingsRow key={key} last={index === 1}>
              <Switch
                label={t(key)}
                description={index === 1 ? t('mobile.settings.audio.lockedHint') : undefined}
                value={processing}
                disabled
                onValueChange={() => undefined}
              />
            </SettingsRow>
          ),
        )}
      </SettingsGroup>

      <ContextChoiceSheet
        visible={contextOpen}
        onClose={() => setContextOpen(false)}
        available={aiContext.available.data}
        loading={aiContext.available.isPending}
        failed={aiContext.available.isError}
        onRetry={() => void aiContext.available.refetch()}
        chosenId={aiContext.chosen?.id ?? null}
        onChoose={aiContext.choose}
      />

      <VoiceSheet
        visible={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        languages={spoken}
        voiceGender={settings.voiceGender}
        voices={settings.voices}
        onGender={(voiceGender) => update((current) => withVoiceGender(current, voiceGender))}
        onVoice={(language, token) =>
          update((current) => {
            const voices = { ...current.voices };
            if (token === undefined) delete voices[language];
            else voices[language] = token;
            return { ...current, voices };
          })
        }
      />
    </ScrollView>
  );
}
