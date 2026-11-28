import { useEffect, useState } from 'react';
import { Button } from '@chatofy/ui/react';
import { t } from '../../src/i18n';
import { WEB_BASE_URL } from '../../src/settings';
import { checkForUpdate, type AvailableUpdate } from '../../src/update-check';

/**
 * A quiet line under the header when a newer release is on the web.
 *
 * Quiet on purpose: Start is this popup's one accent-filled control, and an
 * update is not urgent enough to compete with it, so every action here is ghost
 * and the band sits on the page ground behind a hairline, like the header.
 *
 * Three actions because updating an unpacked extension is three steps the popup
 * cannot take for anyone: fetch the zip, unzip it over the old folder (the page
 * behind "How to update" walks through that), then reload so Chrome reads the new
 * files. Reload is offered here because after unzipping, this popup is the one
 * piece of the extension the person already has open.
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
        <Button
          id="update-download"
          variant="ghost"
          size="sm"
          onClick={() => void chrome.tabs.create({ url: update.downloadUrl })}
        >
          {t('extension.update.download')}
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
