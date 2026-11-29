import { useEffect, useState } from 'react';
import { Button } from '@chatofy/ui/react';
import { formatCredits, loadCredits, type CreditsResult } from '../../src/credits';
import { OPTIONS_PAGE, openExtensionPage } from '../../src/extension-page-tab';
import { t } from '../../src/i18n';
import { openWebLinkFromClick } from '../../src/web-links';
import { ExternalLinkIcon } from '../../src/pages/settings-on-the-web';

/**
 * The popup's last line: what is left to translate with, and the ways to Settings
 * and to the Chatofy website.
 *
 * Credits are a readout here; the split, the plan and the usage rows are on the
 * Settings page, and buying is on the web. The balance is read each time the
 * popup opens signed in — it lives seconds, so there is nothing to keep fresh.
 * A failed read says so in the same place, in muted text and short enough not to
 * be cut off at 320 px: the popup still works
 * without it, and the server refuses a capture that has no credit to spend.
 */
export function PopupFooter({ apiBaseUrl }: { apiBaseUrl: string | undefined }) {
  const [result, setResult] = useState<CreditsResult>();

  useEffect(() => {
    if (apiBaseUrl === undefined) return;
    let current = true;
    // `loadCredits` never throws; a failure arrives as `message`.
    void loadCredits(apiBaseUrl).then((loaded) => {
      if (current) setResult(loaded);
    });
    return () => {
      current = false;
    };
  }, [apiBaseUrl]);

  const balance = result?.balance;
  // A failure is a short line that fits the footer; the full sentence, with its
  // next step, is on the Settings page this footer links to.
  const readout = balance
    ? t('extension.popup.creditsLeft', { credits: formatCredits(balance.totalCredits) })
    : result?.message === undefined
      ? undefined
      : t('extension.popup.creditsUnavailable');

  return (
    <footer
      id="footer"
      className="border-hairline flex flex-none items-center justify-between gap-2 border-t py-1 pr-2 pl-4"
    >
      <p
        id="credits"
        className={`text-hint min-w-0 truncate tabular-nums ${balance ? 'text-foreground' : 'text-muted-foreground'}`}
        title={balance ? readout : result?.message}
      >
        {readout}
      </p>
      <Button
        id="open-settings"
        variant="ghost"
        size="sm"
        className="flex-none"
        onClick={() =>
          void openExtensionPage(OPTIONS_PAGE).catch((error: unknown) =>
            console.warn('[chatofy] could not open Settings', error),
          )
        }
      >
        {t('extension.popup.settings')}
      </Button>
      <Button
        id="open-web"
        variant="ghost"
        size="sm"
        className="flex-none"
        // It leaves the extension for a new tab, so it says so, like the
        // Settings page's web links.
        aria-label={t('extension.web.opensInNewTab', { label: t('extension.popup.openWeb') })}
        onClick={() => openWebLinkFromClick('home')}
      >
        {t('extension.popup.openWeb')}
        <ExternalLinkIcon />
      </Button>
    </footer>
  );
}
