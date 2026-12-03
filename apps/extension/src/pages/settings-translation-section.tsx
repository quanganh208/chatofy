import { Alert, AlertDescription, Button, Switch } from '@chatofy/ui/react';
import { locale, t } from '../i18n';
import { openMicrophonePermissionPage } from '../microphone-permission';
import { firstRunPair } from '../speaker-languages';
import { ContextRow } from './settings-context-row';
import { SettingsGroup, SettingsRow } from './settings-group';
import { SpeakerLanguagePicker } from './speaker-language-picker';
import type { AccountSettings } from './use-account-settings';

/**
 * Who speaks what on a call, whether the user's own speech is translated into
 * it, and which saved AI Context a call runs under.
 *
 * The switch sits right under the languages because it decides the second of
 * the two direction lines the picker spells out: with it off, the others hear
 * the user as they are.
 */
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
      <div className="py-3.5">
        <SpeakerLanguagePicker
          pair={settings?.languagePair ?? firstRunPair(locale)}
          outbound={settings?.outbound ?? false}
          disabled={!settings}
          onChange={(languagePair) => account.change({ languagePair })}
          // Fields as wide as a language name needs, not the whole sheet.
          className="max-w-md"
        />
      </div>
      {/* A separate choice from translating the call: this one opens the
          microphone and translates the user's own speech into it. */}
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
      <ContextRow account={account} signedIn={signedIn} />
    </SettingsGroup>
  );
}
