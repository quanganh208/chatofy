import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@chatofy/ui/react';
import type { VoiceGender } from '@chatofy/types';
import { t } from '../i18n';
import type { VoiceCatalogState } from './use-voice-catalog';

/**
 * Which voice speaks one language, the way web's picker offers it in its `all`
 * scope (`apps/web/src/components/translate/voice-picker.tsx`): two groups,
 * female then male, each led by its own "Default · {gender}" item. Every state
 * is an item, so the trigger never falls back to a placeholder painted as if
 * the field were empty.
 *
 * A token the catalog no longer lists (another engine, a renamed preset) shows
 * the gender's default — which is what the server speaks for it — rather than
 * a Select holding a value no item carries. Loading keeps the trigger's height,
 * a failed lookup says so, and a ready catalog with no voices renders nothing:
 * a backend offering no choice is a real answer.
 *
 * An outline trigger: a choice, not the screen's action.
 */

/** Stands in for "this gender's default". Radix reserves the empty string. */
const DEFAULT_VOICE: Record<VoiceGender, string> = {
  female: '__default_female__',
  male: '__default_male__',
};

const GENDERS: readonly VoiceGender[] = ['female', 'male'];

export const genderLabel = (gender: VoiceGender) =>
  t(gender === 'female' ? 'extension.settings.voiceFemale' : 'extension.settings.voiceMale');

/**
 * The whole row under the label on a phone, beside the sample button, so the
 * button does not drop to a line of its own; a fixed width beside the label
 * from `sm` up.
 */
const TRIGGER_WIDTH = 'w-full min-w-0 flex-1 sm:w-56 sm:flex-none';

/** The name a reader sees for the voice now chosen, for the sample button's label. */
export function chosenVoiceLabel(
  catalog: VoiceCatalogState,
  gender: VoiceGender,
  token: string | undefined,
): string {
  const listed = token === undefined ? undefined : catalog.voices.find((v) => v.token === token);
  return (
    listed?.label ?? t('extension.settings.voiceDefaultGender', { gender: genderLabel(gender) })
  );
}

export function VoicePicker({
  id,
  catalog,
  gender,
  value,
  disabled,
  onChange,
}: {
  /** Put on the trigger, so the row's `<label htmlFor>` names it. */
  id: string;
  catalog: VoiceCatalogState;
  gender: VoiceGender;
  /** The saved token, or undefined for the gender's default. */
  value: string | undefined;
  disabled?: boolean;
  onChange: (token: string | undefined, gender: VoiceGender) => void;
}) {
  if (catalog.status === 'failed') {
    return (
      <p id={id} className="text-muted-foreground text-hint m-0 max-w-[28ch]">
        {t('extension.settings.voiceListFailed')}
      </p>
    );
  }
  if (catalog.status === 'loading') {
    // The trigger's own height, so nothing below it moves when the list lands.
    return <Skeleton aria-hidden className={`${TRIGGER_WIDTH} h-9`} />;
  }
  if (catalog.voices.length === 0) return null;

  const listed = value !== undefined && catalog.voices.some((voice) => voice.token === value);
  return (
    <Select
      value={listed ? value : DEFAULT_VOICE[gender]}
      disabled={disabled}
      onValueChange={(next) => {
        const chosen = catalog.voices.find((voice) => voice.token === next);
        if (chosen) return onChange(chosen.token, chosen.gender);
        // A default: which one it is says which gender now speaks.
        onChange(undefined, next === DEFAULT_VOICE.male ? 'male' : 'female');
      }}
    >
      <SelectTrigger id={id} className={TRIGGER_WIDTH}>
        {/* The closed face names the gender a default speaks in; inside the
            list the group heading already says it, so the option says only
            "Default". */}
        <SelectValue>
          {listed
            ? catalog.voices.find((voice) => voice.token === value)?.label
            : t('extension.settings.voiceDefaultGender', { gender: genderLabel(gender) })}
        </SelectValue>
      </SelectTrigger>
      {/* Roughly eight rows: twenty voices are more than a list should be tall. */}
      <SelectContent className="max-h-[min(18rem,var(--radix-select-content-available-height))]">
        {GENDERS.map((group) => (
          <SelectGroup key={group}>
            <SelectLabel>{genderLabel(group)}</SelectLabel>
            <SelectItem value={DEFAULT_VOICE[group]}>
              {t('extension.settings.voiceDefault')}
            </SelectItem>
            {catalog.voices
              .filter((voice) => voice.gender === group)
              .map((voice) => (
                <SelectItem key={voice.token} value={voice.token}>
                  {voice.label}
                </SelectItem>
              ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
