import { Alert, AlertDescription, Button, SegmentedControl, Switch } from '@chatofy/ui/react';
import { DEFAULT_MIC_PROCESSING, type MicProcessing } from '@chatofy/types';
import { t } from '../i18n';
import { openMicrophonePermissionPage } from '../microphone-permission';
import { voiceOptions } from './capture-choice-labels';
import { SettingsGroup, SettingsRow } from './settings-group';
import type { AccountSettings } from './use-account-settings';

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

/** The reading voice, the outbound leg, and how both microphones are processed. */
export function AudioSection({ account }: { account: AccountSettings }) {
  const { settings } = account;
  const processing = settings?.micProcessing ?? DEFAULT_MIC_PROCESSING;
  return (
    <>
      <SettingsGroup title={t('extension.settings.speech')}>
        <SettingsRow label={t('extension.settings.voice')}>
          <SegmentedControl
            label={t('extension.settings.voice')}
            labelHidden
            value={settings?.voice.gender ?? 'female'}
            disabled={!settings}
            options={voiceOptions()}
            onChange={(gender) => account.setVoice({ gender }, true)}
          />
        </SettingsRow>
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
