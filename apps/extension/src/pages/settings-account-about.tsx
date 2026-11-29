import { useEffect, useState } from 'react';
import { Button } from '@chatofy/ui/react';
import { openUpdatePage } from '../extension-page-tab';
import { t } from '../i18n';
import { WEB_BASE_URL } from '../settings';
import { checkForUpdate, type AvailableUpdate } from '../update-check';
import { CreditsPane } from './credits-pane';
import { SettingsGroup, SettingsRow } from './settings-group';
import { SignInPane } from './sign-in-pane';
import type { WebSignIn } from './use-web-sign-in';

/**
 * The account: its credits and the way out, or the way in when there is none.
 *
 * Signing out is quiet — a ghost button at the end — because it stops a running
 * capture: it belongs below what someone came here to read, not beside it.
 */
export function AccountSection({
  signIn,
  apiBaseUrl,
  onSignOut,
}: {
  signIn: WebSignIn;
  apiBaseUrl?: string;
  onSignOut: () => void;
}) {
  if (signIn.signedIn === undefined) return null;
  if (!signIn.signedIn) {
    return (
      <SettingsGroup>
        <div className="py-4">
          <SignInPane signIn={signIn} />
        </div>
      </SettingsGroup>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <CreditsPane apiBaseUrl={apiBaseUrl} />
      <SettingsGroup>
        {/* No note under the status. The account's email would be the useful
            one, but the extension does not hold it, and "synced across your
            devices" is a claim about preferences, not about who is signed in. */}
        <SettingsRow label={t('extension.settings.signedIn')}>
          <Button id="sign-out" variant="ghost" onClick={onSignOut}>
            {t('common.auth.signOut')}
          </Button>
        </SettingsRow>
      </SettingsGroup>
    </div>
  );
}

/**
 * The version running, and the update notice the popup used to carry.
 *
 * Update is this screen-state's one filled control when a release is waiting: it
 * opens the extension's own update page (or focuses the one open), which writes
 * the new release into the loaded folder and restarts. "See how to update" keeps
 * the by-hand path, and "Restart Chatofy" is for after a by-hand unzip over the
 * folder — the one place it is offered.
 */
export function AboutSection() {
  const version = chrome.runtime.getManifest().version;
  const [update, setUpdate] = useState<AvailableUpdate | null>();

  useEffect(() => {
    let current = true;
    // Never throws; a failure is `null`, the same answer as "nothing newer".
    void checkForUpdate({ webBaseUrl: WEB_BASE_URL, installedVersion: version }).then((found) => {
      if (current) setUpdate(found);
    });
    return () => {
      current = false;
    };
  }, [version]);

  const status =
    update === undefined
      ? t('extension.options.checking')
      : update === null
        ? t('extension.options.noUpdate')
        : t('extension.update.available', { version: update.version });

  return (
    <SettingsGroup>
      <SettingsRow label={t('extension.page.version', { version })} note={status}>
        {update ? (
          <Button id="update-install" onClick={() => void openUpdatePage()}>
            {t('extension.update.install')}
          </Button>
        ) : null}
      </SettingsRow>
      <div className="-mx-3 flex flex-wrap items-center gap-1 py-2">
        <Button
          id="update-how-to"
          variant="ghost"
          size="sm"
          onClick={() => void chrome.tabs.create({ url: `${WEB_BASE_URL}/extension#update` })}
        >
          {t('extension.update.howTo')}
        </Button>
        <Button
          id="update-reload"
          variant="ghost"
          size="sm"
          onClick={() => chrome.runtime.reload()}
        >
          {t('extension.update.reload')}
        </Button>
      </div>
    </SettingsGroup>
  );
}
