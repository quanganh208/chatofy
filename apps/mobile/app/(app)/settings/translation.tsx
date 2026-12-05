/**
 * Translation — web's Translation tab, in its order: Languages (the one-way and the
 * two-way pair), Voice (per language), the default AI Context, Display, then the
 * Microphone, and the line that says where changes go. Every change is saved at
 * once, confirmed in the page, and applies from the next conversation.
 *
 * While a conversation runs, the pairs, the voices (all but volume) and the context are frozen, as on
 * web — they ride the session's start — and a line at the top says so. Display and
 * the microphone stay live.
 *
 * The phone keeps one pair for both modes: the two-way picker shows it as two-way
 * runs it, and a pick in either is the phone's pair from then on.
 *
 * The microphone's three treatments move together: the phone offers its voice
 * processing as one chain (Android's input preset, iOS voice processing), so noise
 * suppression and gain control are shown locked beside echo cancellation, saying why.
 */

import { useState, useSyncExternalStore } from 'react';
import { ScrollView, View } from 'react-native';
import { Lock, Sparkles } from 'lucide-react-native';
import type { Translate } from '@chatofy/i18n';
import type { LanguageCode } from '@chatofy/types';
import { allContexts } from '@/ai-context/context-hints';
import { useAiContextChoice } from '@/ai-context/use-ai-context-choice';
import { ContextChoiceSheet } from '@/components/ai-context/context-choice-sheet';
import { DISPLAY_LABEL, DisplayDefaultsGroup } from '@/components/settings/display-defaults-group';
import { MenuRow } from '@/components/settings/menu-row';
import { PreferencesSyncNote } from '@/components/settings/preferences-sync-note';
import { SettingsGroup, SettingsRow } from '@/components/settings/settings-group';
import { SettingsLede } from '@/components/settings/settings-lede';
import { useTransientNotice } from '@/components/settings/use-transient-notice';
import { VoiceDefaultsGroup } from '@/components/settings/voice-defaults-group';
import { LanguageBar } from '@/components/translate/language-bar';
import { Icon } from '@/components/ui/icon';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { useLocale, useT } from '@/i18n/locale-provider';
import { updateAccountPreferences, useAccountPreferences } from '@/preferences/account-preferences';
import {
  displayPatch,
  displaySettingsFrom,
  type DisplaySettings,
} from '@/preferences/reading-display-preferences';
import type { LanguageVoiceSetup } from '@/translate/language-voice';
import { micLock } from '@/translate/mic-lock';
import { languageNameKey, sentenceLanguageName } from '@/translate/status-text';
import { pairForMode } from '@/translate/translate-mode';
import { useLanguageVoices } from '@/translate/use-language-voices';
import { useTranslateSettings } from '@/translate/use-translate-settings';
import { InlineNotice } from '@/ui/components/inline-notice';

/** A conversation is running on the Translate tab: it holds the microphone. */
function useConversationRunning(): boolean {
  return useSyncExternalStore(
    (listener) => micLock.subscribe(listener),
    () => micLock.heldBy() === 'translate',
  );
}

/** Words the confirmation at render time, so it follows the interface language. */
type SavedSetting = (t: Translate) => string;

export default function TranslationSettingsScreen() {
  const t = useT();
  const { locale } = useLocale();
  const { settings, loaded, update } = useTranslateSettings();
  const { preferences } = useAccountPreferences();
  const voices = useLanguageVoices();
  const aiContext = useAiContextChoice();
  const running = useConversationRunning();
  const saved = useTransientNotice<SavedSetting>();
  const [contextOpen, setContextOpen] = useState(false);
  const display = displaySettingsFrom(preferences.reading);
  const contexts = allContexts(aiContext.available.data);
  const oneWay = pairForMode(settings.pair, 'one-way');
  const twoWay = pairForMode(settings.pair, 'two-way');

  const confirm = (name: SavedSetting) => saved.show(name);

  const saveVoice = (language: LanguageCode, patch: Partial<LanguageVoiceSetup>) => {
    voices.change(language, patch);
    confirm((tr) =>
      tr('web.translate.voiceSettingsFor', {
        language: sentenceLanguageName(locale, tr(languageNameKey(language))),
      }),
    );
  };

  const saveDisplay = (change: Partial<DisplaySettings>) => {
    updateAccountPreferences(displayPatch(change));
    const field = Object.keys(change)[0] as keyof DisplaySettings | undefined;
    if (field) confirm((tr) => tr(DISPLAY_LABEL[field]));
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="flex-1 bg-background"
      contentContainerClassName="gap-8 px-4 pb-8 pt-4"
    >
      <SettingsLede text={t('mobile.settings.translationDescription')} />

      {running ? (
        <View className="flex-row items-start gap-2 px-1">
          <Icon as={Lock} size={14} className="mt-1 text-muted-foreground" />
          <Text className="flex-1 text-sm text-muted-foreground">
            {t('web.settings.lockedWhileRunning')}
          </Text>
        </View>
      ) : null}

      {saved.notice ? (
        <InlineNotice message={t('web.settings.saved', { setting: saved.notice(t) })} />
      ) : null}

      <View className="gap-4">
        <Text
          accessibilityRole="header"
          className="px-1 text-xs font-semibold uppercase text-muted-foreground"
        >
          {t('web.settings.groupLanguages')}
        </Text>
        <View className="gap-2">
          <Text className="px-1 text-sm font-medium">{t('web.chrome.navTranslate')}</Text>
          <LanguageBar
            pair={oneWay}
            mode="one-way"
            locked={!loaded || running}
            onChange={(pair) => {
              update((current) => ({ ...current, pair }));
              confirm((tr) => tr('web.settings.oneWayPair'));
            }}
          />
        </View>
        <View className="gap-2">
          <Text className="px-1 text-sm font-medium">{t('web.chrome.navTranslateTwoWay')}</Text>
          <LanguageBar
            pair={twoWay}
            mode="two-way"
            locked={!loaded || running}
            onChange={(pair) => {
              update((current) => ({ ...current, pair }));
              confirm((tr) => tr('web.settings.twoWayPair'));
            }}
          />
        </View>
      </View>

      <VoiceDefaultsGroup
        setupFor={voices.setupFor}
        openFirst={oneWay.target}
        running={running}
        onChange={saveVoice}
      />

      {/* As on web, the group exists only once the account has a context to pick. */}
      {aiContext.available.isSuccess && contexts.length > 0 ? (
        <SettingsGroup title={t('web.settings.groupDefaultContext')}>
          <MenuRow
            icon={Sparkles}
            title={aiContext.chosen?.name ?? t('web.translate.contextNone')}
            description={aiContext.chosen?.topic ?? undefined}
            onPress={() => setContextOpen(true)}
            disabled={running}
            last
          />
        </SettingsGroup>
      ) : null}

      <DisplayDefaultsGroup settings={display} onChange={saveDisplay} />

      <SettingsGroup
        title={t('web.settings.groupMicrophone')}
        footer={`${t('mobile.settings.audio.description')} ${t('web.preferences.audioHint')}`}
      >
        <SettingsRow>
          {/* Disabled until the stored value is read, so a tap cannot save over it. */}
          <Switch
            label={t('common.audio.echoCancellation')}
            description={`${t('web.preferences.audio.echoCancellationHint')} ${t('web.preferences.audio.conferenceNote')}`}
            value={settings.micProcessing.echoCancellation}
            disabled={!loaded}
            onValueChange={(on) => {
              update((current) => ({
                ...current,
                micProcessing: { echoCancellation: on, noiseSuppression: on, autoGainControl: on },
              }));
              confirm((tr) => tr('common.audio.echoCancellation'));
            }}
          />
        </SettingsRow>
        {(['noiseSuppression', 'autoGainControl'] as const).map((key) => (
          <SettingsRow key={key}>
            <Switch
              label={t(`common.audio.${key}`)}
              description={`${t(`web.preferences.audio.${key}Hint`)} ${t('mobile.settings.audio.lockedHint')}`}
              value={settings.micProcessing[key]}
              disabled
              onValueChange={() => undefined}
            />
          </SettingsRow>
        ))}
        <SettingsRow last>
          <Text className="py-2 text-sm text-prose">{t('common.audio.recommendation')}</Text>
        </SettingsRow>
      </SettingsGroup>

      <PreferencesSyncNote />

      <ContextChoiceSheet
        visible={contextOpen}
        onClose={() => setContextOpen(false)}
        available={aiContext.available.data}
        loading={aiContext.available.isPending}
        failed={aiContext.available.isError}
        onRetry={() => void aiContext.available.refetch()}
        chosenId={aiContext.chosen?.id ?? null}
        onChoose={(contextId) => {
          aiContext.choose(contextId);
          confirm((tr) => tr('web.translate.context'));
        }}
      />
    </ScrollView>
  );
}
