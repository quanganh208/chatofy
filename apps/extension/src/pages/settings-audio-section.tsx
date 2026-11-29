import { languageNameForSentence } from '@chatofy/i18n';
import { Alert, AlertDescription, Button, Switch } from '@chatofy/ui/react';
import { DEFAULT_MIC_PROCESSING, type LanguageCode, type MicProcessing } from '@chatofy/types';
import { locale, t } from '../i18n';
import { openMicrophonePermissionPage } from '../microphone-permission';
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
 * "Also translate what I say" with the voice the others hear while it is on.
 * The switch heads the group it controls rather than a group of its own, so the
 * page reads as two directions and not three unrelated settings. Then how both
 * microphones are processed.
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

      <SettingsGroup
        title={t('extension.settings.outboundVoice')}
        note={
          settings?.outbound && outboundLanguage
            ? t('extension.settings.outboundVoiceNote', { language: name(outboundLanguage) })
            : undefined
        }
      >
        {/* A separate choice from translating the meeting: this one opens the
            microphone and translates the user's own speech. */}
        <SettingsRow label={t('extension.settings.outbound')} htmlFor="outbound">
          <Switch
            id="outbound"
            checked={settings?.outbound ?? false}
            disabled={!settings}
            onCheckedChange={(outbound) => account.change({ outbound })}
          />
        </SettingsRow>
        {account.microphoneNeeded ? (
          <div className="py-3.5">
            <Alert variant="warning">
              <AlertDescription className="flex flex-col items-start gap-2">
                {t('extension.settings.microphoneNeeded')}
                <Button
                  id="mic-allow"
                  size="sm"
                  variant="outline"
                  onClick={() => void openMicrophonePermissionPage()}
                >
                  {t('extension.settings.allowMicrophone')}
                </Button>
              </AlertDescription>
            </Alert>
          </div>
        ) : null}
        {/* Only while the user's own speech is translated: the language the
            other people hear has a voice of its own. */}
        {settings?.outbound && outboundLanguage ? (
          <VoiceRows
            account={account}
            kind="outbound"
            language={outboundLanguage}
            voice={settings.outboundVoice}
            preview={preview}
          />
        ) : null}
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
