/**
 * Settings › Translation › Voice — web's `VoiceDefaultsSection`: one row per
 * language, since each keeps its own setup and a one-way conversation may translate
 * into any of them. A folded row still says whether that language is spoken; the
 * one-way target, the voice a new conversation most likely uses, starts open.
 *
 * Open, a row holds that language's speak switch and its voice (gender and voice,
 * in the Translate screen's voice sheet). Everything is frozen while a conversation
 * runs, because it rides the session's start.
 */

import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AudioLines, ChevronDown, ChevronUp } from 'lucide-react-native';
import {
  LANGUAGE_CODES,
  type LanguageCode,
  type UserPreferences,
  type UserPreferencesPatch,
} from '@chatofy/types';
import { VoiceSheet } from '@/components/translate/voice-sheet';
import { Icon } from '@/components/ui/icon';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import {
  genderPatch,
  languageVoiceFrom,
  speakPatch,
  voicePatch,
} from '@/preferences/language-voice-preferences';
import { languageNameKey } from '@/translate/status-text';
import { MenuRow } from './menu-row';
import { SettingsGroup } from './settings-group';

interface VoiceDefaultsGroupProps {
  preferences: UserPreferences;
  /** The one-way target, open when the page opens. */
  openFirst: LanguageCode;
  locked: boolean;
  /** Saves one language's change; `language` names it in the confirmation. */
  onChange: (language: LanguageCode, patch: UserPreferencesPatch) => void;
}

export function VoiceDefaultsGroup({
  preferences,
  openFirst,
  locked,
  onChange,
}: VoiceDefaultsGroupProps) {
  const t = useT();
  const [open, setOpen] = useState<ReadonlySet<LanguageCode>>(() => new Set([openFirst]));
  const [sheetFor, setSheetFor] = useState<LanguageCode | null>(null);
  const sheetVoice = sheetFor ? languageVoiceFrom(preferences, sheetFor) : null;

  const toggle = (language: LanguageCode) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(language)) next.delete(language);
      else next.add(language);
      return next;
    });

  return (
    <SettingsGroup title={t('web.settings.groupVoice')}>
      {LANGUAGE_CODES.map((language, index) => {
        const voice = languageVoiceFrom(preferences, language);
        const expanded = open.has(language);
        const last = index === LANGUAGE_CODES.length - 1;
        return (
          <View key={language} className={cn(!last && 'border-b border-border')}>
            <Pressable
              onPress={() => toggle(language)}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              className="min-h-12 flex-row items-center gap-4 px-4 py-2 active:bg-muted"
            >
              <Text className="flex-1 text-base font-medium" numberOfLines={1}>
                {t(languageNameKey(language))}
              </Text>
              <Text className="text-sm text-muted-foreground">
                {`${t('web.translate.speakTranslation')}: ${t(
                  voice.speak ? 'web.translate.speakOn' : 'web.translate.speakOff',
                )}`}
              </Text>
              <Icon
                as={expanded ? ChevronUp : ChevronDown}
                size={18}
                className="text-muted-foreground"
              />
            </Pressable>
            {expanded ? (
              <View>
                <View className="px-4">
                  <Switch
                    label={t('web.translate.speakTranslation')}
                    value={voice.speak}
                    disabled={locked}
                    onValueChange={(speak) => onChange(language, speakPatch(language, speak))}
                  />
                </View>
                <MenuRow
                  icon={AudioLines}
                  title={t('web.translate.voiceSettings')}
                  onPress={() => {
                    if (!locked) setSheetFor(language);
                  }}
                  last
                />
              </View>
            ) : null}
          </View>
        );
      })}

      {sheetFor && sheetVoice ? (
        <VoiceSheet
          visible
          onClose={() => setSheetFor(null)}
          languages={[sheetFor]}
          voiceGender={sheetVoice.gender}
          voices={sheetVoice.voice ? { [sheetFor]: sheetVoice.voice } : {}}
          onGender={(gender) => {
            if (gender !== sheetVoice.gender) onChange(sheetFor, genderPatch(sheetFor, gender));
          }}
          onVoice={(language, token) => onChange(language, voicePatch(language, token))}
        />
      ) : null}
    </SettingsGroup>
  );
}
