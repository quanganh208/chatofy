import { useEffect, useState } from 'react';
import { Button } from '@chatofy/ui/react';
import { t } from '../../src/i18n';
import { WEB_BASE_URL } from '../../src/settings';
import { checkForUpdate, type AvailableUpdate } from '../../src/update-check';
import { openUpdatePage } from '../../src/extension-page-tab';

/**
 * A quiet line under the header when a newer release is on the web.
 *
 * Quiet on purpose: Start is this popup's one accent-filled control, and an
 * update is not urgent enough to compete with it, so every action here is ghost
 * and the band sits on the page ground behind a hairline, like the header.
 *
 * Three actions. Update opens the extension's own update page in a tab (or focuses
 * the one already open), which
 * writes the new release into the folder Chrome loaded this one from and restarts
 * it — a tab, because the folder picker it needs would close this popup. "How to
 * update" keeps the by-hand path (download, unzip, load the new folder) for a
 * browser that cannot edit folders, or a reader who would rather. Reload is for
 * after a by-hand unzip over the loaded folder: this popup is the one piece of the extension the
 * person already has open.
 *
 * Renders nothing until the check answers, and nothing when it fails.
 */
export function UpdateNotice({ hidden }: { hidden: boolean }) {
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);

  useEffect(() => {
    let current = true;
    // `checkForUpdate` never throws; a failure is `null`.
    void checkForUpdate({
      webBaseUrl: WEB_BASE_URL,
      installedVersion: chrome.runtime.getManifest().version,
    }).then((found) => {
      if (current) setUpdate(found);
    });
    return () => {
      current = false;
    };
  }, []);

  if (!update) return null;

  return (
    <section
      id="update"
      hidden={hidden}
      aria-labelledby="update-title"
      className="border-hairline flex flex-none flex-col gap-1 border-b px-4 py-2"
    >
      <p id="update-title" className="text-hint text-foreground font-medium">
        {t('extension.update.available', { version: update.version })}
      </p>
      <div className="-mx-3 flex flex-wrap items-center">
        <Button id="update-install" variant="ghost" size="sm" onClick={() => void openUpdatePage()}>
          {t('extension.update.install')}
        </Button>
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
    </section>
  );
}
