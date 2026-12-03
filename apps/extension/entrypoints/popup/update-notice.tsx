import { useEffect, useState } from 'react';
import { Button } from '@chatofy/ui/react';
import { t } from '../../src/i18n';
import { WEB_BASE_URL } from '../../src/settings';
import { checkForUpdate, type AvailableUpdate } from '../../src/update-check';
import { openExtensionPage, UPDATE_PAGE } from '../../src/extension-page-tab';
import { START_HASH } from '../../src/pages/update-steps';

/**
 * A quiet line under the header when a newer release is on the web.
 *
 * Quiet on purpose: Start is this popup's one accent-filled control, and an
 * update is not urgent enough to compete with it, so every action here is ghost
 * and the band sits on the page ground behind a hairline, like the header.
 *
 * Two actions. Update opens the extension's own update page in a tab (or focuses
 * the one already open), which
 * writes the new release into the folder Chrome loaded this one from and restarts
 * it — a tab, because the folder picker it needs would close this popup. It opens
 * at `#start`: with a folder saved and Chrome's permission still held, that click
 * was the whole decision and the page starts at once. The release notes stay on
 * that page; this band only names the version, so it stays one line. "How to
 * update" keeps the by-hand path (download, unzip, load the new folder) for a
 * browser that cannot edit folders, or a reader who would rather. Restarting
 * after a by-hand unzip lives in Settings › About, beside the version it changes:
 * a third button here would be a third answer to one question.
 *
 * Renders nothing until the check answers, and nothing when it fails.
 */
export function UpdateNotice() {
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
      aria-labelledby="update-title"
      className="border-hairline flex flex-none flex-col gap-1 border-b px-4 py-2"
    >
      <p id="update-title" className="text-hint text-foreground font-medium">
        {t('extension.update.available', { version: update.version })}
      </p>
      <div className="-mx-3 flex flex-wrap items-center">
        <Button
          id="update-install"
          variant="ghost"
          size="sm"
          onClick={() => void openExtensionPage(UPDATE_PAGE, START_HASH.slice(1))}
        >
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
      </div>
    </section>
  );
}
