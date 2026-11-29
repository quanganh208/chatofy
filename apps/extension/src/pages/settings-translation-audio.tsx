import {
  Alert,
  AlertDescription,
  Button,
  LanguagePairPicker,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@chatofy/ui/react';
import { DEFAULT_MIC_PROCESSING, type MicProcessing } from '@chatofy/types';
import { t } from '../i18n';
import { openMicrophonePermissionPage } from '../microphone-permission';
import { DEFAULT_CAPTURE_PAIR } from '../settings';
import { PAIR_LABELS, VOICE_OPTIONS, languageName } from './capture-choice-labels';
import { SettingsGroup, SettingsRow } from './settings-group';
import type { AccountSettings } from './use-account-settings';

/**
 * Stands for "no context" in the picker's own value space.
 *
 * Radix `Select` reserves an empty string to mean "nothing selected", so a real
 * option cannot use it. A context's id is a `z.uuid()`, so this never collides.
 */
const NO_CONTEXT_VALUE = 'none';

/** The three browser mic processing switches, in the order they are listed. */
const MIC_PROCESSING_OPTIONS: ReadonlyArray<{
  key: keyof MicProcessing;
  id: string;
  label: string;
  detail: string;
}> = [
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

/** Which way a call is read, and which saved AI Context it runs under. */
export function TranslationSection({
  account,
  signedIn,
}: {
  account: AccountSettings;
  signedIn: boolean;
}) {
  const { settings, contexts } = account;
  return (
    <SettingsGroup>
      {/* The picker names itself ("Languages") above its two sides. */}
      <div className="py-3.5">
        <LanguagePairPicker
          value={settings?.languagePair ?? DEFAULT_CAPTURE_PAIR}
          disabled={!settings}
          labels={PAIR_LABELS}
          nameLanguage={languageName}
          onChange={(languagePair) => account.change({ languagePair })}
        />
      </div>
      {/* Authoring happens on web; this only selects. With nothing to select the
          row says where contexts come from instead of showing an empty control. */}
      <SettingsRow
        label={t('extension.settings.context')}
        htmlFor={contexts.length > 0 ? 'context' : undefined}
        note={
          contexts.length > 0 ? undefined : signedIn ? (
            t('extension.options.noContexts')
          ) : (
            // The way in, not only the reason: Account holds the sign-in.
            <a
              id="contexts-sign-in"
              href="#account"
              className="text-foreground font-medium underline underline-offset-2"
            >
              {t('extension.options.contextsSignIn')}
            </a>
          )
        }
      >
        {contexts.length > 0 ? (
          <Select
            // Reconciled against the list: a context deleted on web leaves its id in
            // storage, and a value no item carries renders a blank trigger.
            value={
              settings?.contextId && contexts.some((context) => context.id === settings.contextId)
                ? settings.contextId
                : NO_CONTEXT_VALUE
            }
            disabled={!settings}
            onValueChange={(value) =>
              account.setContext(value === NO_CONTEXT_VALUE ? undefined : value)
            }
          >
            <SelectTrigger id="context" className="w-64">
              <SelectValue placeholder={t('extension.settings.noContext')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CONTEXT_VALUE}>{t('extension.settings.noContext')}</SelectItem>
              {contexts.map((context) => (
                <SelectItem key={context.id} value={context.id}>
                  {context.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </SettingsRow>
    </SettingsGroup>
  );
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
            value={settings?.voiceGender ?? 'female'}
            disabled={!settings}
            options={VOICE_OPTIONS}
            onChange={(voiceGender) => account.change({ voiceGender })}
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
        {MIC_PROCESSING_OPTIONS.map((option) => (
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
