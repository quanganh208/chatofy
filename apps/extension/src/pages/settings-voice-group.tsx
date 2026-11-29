import { languageNameForSentence } from '@chatofy/i18n';
import { Button, SegmentedControl, Slider, Switch } from '@chatofy/ui/react';
import type { LanguageCode, VoicePreviewRequest } from '@chatofy/types';
import { intlLocale, locale, t } from '../i18n';
import type { CaptureVoice } from '../messages';
import { SettingsGroup, SettingsRow } from './settings-group';
import { chosenVoiceLabel, VoicePicker } from './settings-voice-picker';
import type { AccountSettings } from './use-account-settings';
import { useVoiceCatalog } from './use-voice-catalog';
import type { VoicePreview } from './use-voice-preview';

/** Web's speed presets (`apps/web/src/lib/translate-settings.ts`), so both offer the same six. */
const SPEED_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

/**
 * The preset nearest a stored rate. A rate web or an older build stored off the
 * grid (0.9) would otherwise leave the control with no segment selected, which
 * reads as a control that lost its value. Display only: nothing is written back.
 */
function nearestPreset(speed: number): number {
  let nearest: number = SPEED_PRESETS[0];
  for (const preset of SPEED_PRESETS) {
    if (Math.abs(preset - speed) < Math.abs(nearest - speed)) nearest = preset;
  }
  return nearest;
}

/**
 * How one language is spoken: the meeting's translation (`kind: 'meeting'`,
 * with its read-aloud switch and volume) or the user's own, which the other
 * people hear (`kind: 'outbound'`: always spoken, so no switch; no volume,
 * because the stored one is the reader's listening level for that language and
 * the people in the meeting set how loud they hear it). Each edits
 * `voices[language]` and nothing else in the account, through the worker so a
 * running capture follows: volume at once, the rest from the next turn.
 *
 * Nothing here is filled with the accent: the switch, the segments and the
 * slider are readouts of a state, and the sample button is outline.
 */
export function VoiceGroup({
  account,
  kind,
  language,
  voice,
  preview,
}: {
  account: AccountSettings;
  kind: 'meeting' | 'outbound';
  language: LanguageCode;
  /** Resolved; `speak` and `volume` are absent for the outbound voice. */
  voice: Omit<CaptureVoice, 'speak' | 'volume'> & { speak?: boolean; volume?: number };
  preview: VoicePreview;
}) {
  const { signedIn } = account;
  const apiBaseUrl = account.settings?.apiBaseUrl;
  const catalog = useVoiceCatalog(apiBaseUrl, language, signedIn);
  const disabled = !signedIn || !account.settings;
  const speaks = voice.speak ?? true;
  // The outbound sample plays at full level, as that leg does.
  const volume = voice.volume ?? 1;
  const id = (name: string) => `${kind}-${name}`;
  const languageName = languageNameForSentence(t, locale, language);

  const playing = preview.state.language === language && preview.state.phase !== 'idle';
  const failure = preview.state.failure?.language === language ? preview.state.failure : null;
  const voiceName = chosenVoiceLabel(catalog, voice.gender, voice.voice);
  const sampleRequest = (): VoicePreviewRequest => {
    const request: VoicePreviewRequest = { language, gender: voice.gender, speed: voice.speed };
    if (voice.voice !== undefined) request.voice = voice.voice;
    return request;
  };

  const number = new Intl.NumberFormat(intlLocale);
  const percent = new Intl.NumberFormat(intlLocale, { style: 'percent' }).format(volume);
  // Hidden only on an explicit "no": an API that does not say keeps the control.
  const speedApplies = catalog.speedAdjustable !== false;

  return (
    <SettingsGroup
      title={
        kind === 'meeting'
          ? t('extension.settings.voiceFor', { language: languageName })
          : t('extension.settings.outboundVoice')
      }
      note={
        !signedIn
          ? t('extension.settings.voiceSignIn')
          : kind === 'outbound'
            ? `${t('extension.settings.outboundVoiceNote', { language: languageName })} ${t('extension.settings.voiceSynced')}`
            : t('extension.settings.voiceSynced')
      }
    >
      {kind === 'meeting' ? (
        <SettingsRow label={t('extension.settings.speak')} htmlFor={id('speak')}>
          <Switch
            id={id('speak')}
            checked={speaks}
            disabled={disabled}
            onCheckedChange={(speak) => account.setVoice({ speak }, true, language)}
          />
        </SettingsRow>
      ) : null}
      {speaks ? (
        <>
          <SettingsRow
            label={t('extension.settings.voice')}
            htmlFor={
              catalog.status === 'ready' && catalog.voices.length > 0 ? id('voice') : undefined
            }
            note={
              failure ? (
                <span id={id('sample-failed')} role="alert" className="text-destructive">
                  {failure.message}
                </span>
              ) : undefined
            }
          >
            <VoicePicker
              id={id('voice')}
              catalog={catalog}
              gender={voice.gender}
              value={voice.voice}
              disabled={disabled}
              onChange={(token, gender) =>
                account.setVoice({ voice: token ?? null, gender }, true, language)
              }
            />
            <Button
              id={id('sample')}
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              aria-label={
                playing
                  ? t('extension.settings.voicePreviewStop')
                  : t('extension.settings.voicePreviewLabel', { voice: voiceName })
              }
              aria-describedby={failure ? id('sample-failed') : undefined}
              onClick={() =>
                playing ? preview.stop() : void preview.play(sampleRequest(), volume)
              }
            >
              {playing
                ? t('extension.settings.voicePreviewStop')
                : t('extension.settings.voicePreview')}
            </Button>
            <span role="status" className="sr-only">
              {playing && preview.state.phase === 'playing'
                ? t('extension.settings.voicePreviewPlaying')
                : ''}
            </span>
          </SettingsRow>
          {speedApplies ? (
            <SettingsRow label={t('extension.settings.speed')}>
              <SegmentedControl
                label={t('extension.settings.speed')}
                labelHidden
                density="compact"
                equalWidth
                value={String(nearestPreset(voice.speed))}
                disabled={disabled}
                options={SPEED_PRESETS.map((preset) => ({
                  value: String(preset),
                  label: t('extension.settings.speedValue', { speed: number.format(preset) }),
                }))}
                onChange={(value) => account.setVoice({ speed: Number(value) }, true, language)}
              />
            </SettingsRow>
          ) : null}
          {kind === 'meeting' ? (
            <SettingsRow label={t('extension.settings.volume')}>
              <Slider
                id={id('volume')}
                aria-label={t('extension.settings.volume')}
                className="w-40"
                value={[volume]}
                min={0}
                max={1}
                // Every reachable position is its own whole percent in the readout.
                step={0.01}
                disabled={disabled}
                onValueChange={([next]) => {
                  // Radix types the payload as a possibly-empty array; a single-thumb
                  // slider always reports one value.
                  if (next === undefined) return;
                  // Live only while dragging: heard in a running capture and in a
                  // sample playing here, written to the account once, on release.
                  preview.setVolume(language, next);
                  account.setVoice({ volume: next }, false, language);
                }}
                onValueCommit={([next]) => {
                  if (next !== undefined) account.setVoice({ volume: next }, true, language);
                }}
              />
              <span className="text-muted-foreground text-hint w-10 text-right tabular-nums">
                {percent}
              </span>
            </SettingsRow>
          ) : null}
        </>
      ) : null}
    </SettingsGroup>
  );
}
