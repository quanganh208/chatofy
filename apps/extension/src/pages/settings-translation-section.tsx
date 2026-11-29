import { LanguagePairPicker } from '@chatofy/ui/react';
import { representablePair, type SessionLanguagePair } from '@chatofy/types';
import { DEFAULT_CAPTURE_PAIR } from '../settings';
import { detectOption, languageName, pairLabels } from './capture-choice-labels';
import { ContextRow } from './settings-context-row';
import { SettingsGroup } from './settings-group';
import type { AccountSettings } from './use-account-settings';

/** Which way a call is read, and which saved AI Context it runs under. */
export function TranslationSection({
  account,
  signedIn,
}: {
  account: AccountSettings;
  signedIn: boolean;
}) {
  const { settings } = account;
  return (
    <SettingsGroup>
      {/* The picker names itself ("Languages") above its two sides. */}
      <div className="py-3.5">
        <LanguagePairPicker<SessionLanguagePair>
          value={settings?.languagePair ?? DEFAULT_CAPTURE_PAIR}
          disabled={!settings}
          labels={pairLabels()}
          nameLanguage={languageName}
          detectOption={detectOption((settings?.languagePair ?? DEFAULT_CAPTURE_PAIR).target)}
          // A pick the server cannot honour (detect into a language it cannot identify) becomes a declared pair.
          onChange={(languagePair) =>
            account.change({ languagePair: representablePair(languagePair) })
          }
        />
      </div>
      <ContextRow account={account} signedIn={signedIn} />
    </SettingsGroup>
  );
}
