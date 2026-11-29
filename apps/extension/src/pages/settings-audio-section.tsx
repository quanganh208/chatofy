import { Alert, AlertDescription, Button, Switch } from '@chatofy/ui/react';
import { DEFAULT_MIC_PROCESSING, type MicProcessing } from '@chatofy/types';
import { t } from '../i18n';
import { openMicrophonePermissionPage } from '../microphone-permission';
import { outboundPairOf } from '../outbound-language-pair';
import { SettingsGroup, SettingsRow } from './settings-group';
import { VoiceGroup } from './settings-voice-group';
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
 * The voice the meeting is read in, the outbound leg, the voice the other
 * people hear while it is on, and how both microphones are processed.
 *
 * One sample player for the whole section, so the two voice groups can never
 * play over each other.
 */
export function AudioSection({ account }: { account: AccountSettings }) {
  const { settings } = account;
  const processing = settings?.micProcessing ?? DEFAULT_MIC_PROCESSING;
  const preview = useVoicePreview(settings?.apiBaseUrl);
  return (
    <>
      {settings ? (
        <VoiceGroup
          account={account}
          kind="meeting"
          language={settings.languagePair.target}
          voice={settings.voice}
          preview={preview}
        />
      ) : null}

      <SettingsGroup title={t('extension.settings.speech')}>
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
      </SettingsGroup>

      {/* Only while the user's own speech is translated: the language the other
          people hear has a voice of its own. */}
      {settings?.outbound ? (
        <VoiceGroup
          account={account}
          kind="outbound"
          language={outboundPairOf(settings.languagePair).target}
          voice={settings.outboundVoice}
          preview={preview}
        />
      ) : null}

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
