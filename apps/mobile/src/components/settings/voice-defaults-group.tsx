/**
 * Settings › Translation › Voice — web's `VoiceDefaultsSection`: one row per
 * language, since each keeps its own setup and a one-way conversation may translate
 * into any of them. A folded row still says whether that language is spoken; the
 * one-way target, the voice a new conversation most likely uses, starts open.
 *
 * Open, a row holds the same `LanguageVoicePanel` the Translate screen's voice sheet
 * renders — speak, voice, speed and volume — so the two surfaces cannot offer
 * different controls. As on web, a running conversation freezes everything but
 * volume, because the rest rides the session's start. Nothing plays here, so a
 * dragged volume is only saved; the Translate screen underneath, which owns the
 * running conversation, sees the saved value and moves its gain stage
 * (`use-live-volumes.ts`), as web's panel does under its Settings dialog.
 */

import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { LANGUAGE_CODES, type LanguageCode } from '@chatofy/types';
import { LanguageVoicePanel } from '@/components/translate/language-voice-panel';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import type { LanguageVoiceSetup } from '@/translate/language-voice';
import { languageNameKey } from '@/translate/status-text';
import { SettingsGroup } from './settings-group';

interface VoiceDefaultsGroupProps {
  setupFor: (language: LanguageCode) => LanguageVoiceSetup;
  /** The one-way target, open when the page opens. */
  openFirst: LanguageCode;
  /** A conversation is running: everything but volume is frozen. */
  running: boolean;
  /** Saves one language's change; `language` names it in the confirmation. */
  onChange: (language: LanguageCode, patch: Partial<LanguageVoiceSetup>) => void;
}

export function VoiceDefaultsGroup({
  setupFor,
  openFirst,
  running,
  onChange,
}: VoiceDefaultsGroupProps) {
  const t = useT();
  const [open, setOpen] = useState<ReadonlySet<LanguageCode>>(() => new Set([openFirst]));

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
        const setup = setupFor(language);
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
                  setup.speak ? 'web.translate.speakOn' : 'web.translate.speakOff',
                )}`}
              </Text>
              <Icon
                as={expanded ? ChevronUp : ChevronDown}
                size={18}
                className="text-muted-foreground"
              />
            </Pressable>
            {expanded ? (
              <View className="px-4 pb-4">
                <LanguageVoicePanel
                  language={language}
                  setup={setup}
                  running={running}
                  onChange={(patch) => onChange(language, patch)}
                  onVolume={() => undefined}
                />
              </View>
            ) : null}
          </View>
        );
      })}
    </SettingsGroup>
  );
}
