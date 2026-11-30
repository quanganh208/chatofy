import { languageNameForSentence } from '@chatofy/i18n';
import { Switch } from '@chatofy/ui/react';
import { DEFAULT_MIC_PROCESSING, type LanguageCode, type MicProcessing } from '@chatofy/types';
import { locale, t } from '../i18n';
import { outboundPairOf } from '../outbound-language-pair';
import { SettingsGroup, SettingsRow } from './settings-group';
import { PageLead } from './page-frame';
import { VoiceRows } from './settings-voice-group';
import type { AccountSettings } from './use-account-settings';
import { useVoicePreview } from './use-voice-preview';

/**
 * The three browser mic processing switches, in the order they are listed.
 * Built on use so the words are the current interface language's.
 */
function micProcessingOptions(): ReadonlyArray<{
  key: keyof MicProcessing;
  id: string;
  label: string;
  detail: string;
}> {
  return [
    {
      key: 'echoCancellation',
      id: 'mic-echo-cancellation',
      label: t('common.audio.echoCancellation'),
      detail: t('extension.settings.echoCancellationDetail'),
    },
    {
      key: 'noiseSuppression',
      id: 'mic-noise-suppression',
      label: t('common.audio.noiseSuppression'),
      detail: t('extension.settings.noiseSuppressionDetail'),
    },
    {
      key: 'autoGainControl',
      id: 'mic-auto-gain-control',
      label: t('common.audio.autoGainControl'),
      detail: t('extension.settings.autoGainControlDetail'),
    },
  ];
}

/**
 * Two groups, one per direction: the voice the meeting is read to you in, then
 * the voice the others hear you in while "Translate what you say into the call"
 * is on (switched under Translation). Then how both microphones are processed.
 *
 * That the voices are kept with the account is said once, under the page title,
 * because it is true of both groups.
 *
 * One sample player for the whole section, so the two voice groups can never
 * play over each other.
 */
export function AudioSection({ account }: { account: AccountSettings }) {
  const { settings } = account;
  const processing = settings?.micProcessing ?? DEFAULT_MIC_PROCESSING;
  const preview = useVoicePreview(settings?.apiBaseUrl);
  const name = (language: LanguageCode) => languageNameForSentence(t, locale, language);
  const outboundLanguage = settings ? outboundPairOf(settings.languagePair).target : null;
  return (
    <>
      <PageLead>
        {account.signedIn
          ? t('extension.settings.voiceSynced')
          : t('extension.settings.voiceSignIn')}
      </PageLead>

      {settings ? (
        <SettingsGroup
          title={t('extension.settings.voiceFor', { language: name(settings.languagePair.target) })}
          note={t('extension.settings.voiceForNote')}
        >
          <VoiceRows
            account={account}
            kind="meeting"
            language={settings.languagePair.target}
            voice={settings.voice}
            preview={preview}
          />
        </SettingsGroup>
      ) : null}

      {/* The voice the other people hear the user in. The switch that turns the
          user's leg on lives under Translation, beside the languages it adds a
          direction to; until it is on there is no voice here to choose. */}
      <SettingsGroup
        title={t('extension.settings.outboundVoice')}
        note={
          settings?.outbound && outboundLanguage
            ? t('extension.settings.outboundVoiceNote', { language: name(outboundLanguage) })
            : undefined
        }
      >
        {settings?.outbound && outboundLanguage ? (
          <VoiceRows
            account={account}
            kind="outbound"
            language={outboundLanguage}
            voice={settings.outboundVoice}
            preview={preview}
          />
        ) : (
          <p id="outbound-voice-off" className="text-muted-foreground text-hint m-0 py-3.5">
            {t('extension.settings.outboundVoiceOff')}
          </p>
        )}
      </SettingsGroup>

      {/* Both microphones a capture opens use these: the one that translates what
          the user says and the one that measures echo. A change reopens a running
          capture, like the other settings sent to the worker. */}
      <SettingsGroup
        title={t('extension.settings.audioProcessing')}
        note={t('common.audio.recommendation')}
      >
        {micProcessingOptions().map((option) => (
          <SettingsRow
            key={option.key}
            label={option.label}
            note={option.detail}
            htmlFor={option.id}
            inline
          >
            <Switch
              id={option.id}
              checked={processing[option.key]}
              disabled={!settings}
              onCheckedChange={(checked) =>
                account.change({ micProcessing: { ...processing, [option.key]: checked } })
              }
            />
          </SettingsRow>
        ))}
      </SettingsGroup>
    </>
  );
}
