import type { MessageKey } from '@chatofy/i18n';
import { Button } from '@chatofy/ui/react';
import { t } from '../i18n';
import { openWebLinkFromClick, type WebLinkName } from '../web-links';
import { SettingsGroup, SettingsRow } from './settings-group';

/**
 * What the extension does not do itself, and where on the web it is done: AI
 * Contexts, the glossary, history, the team, billing and the profile. Links
 * out rather than a second copy of those screens, which would drift from the
 * real ones.
 *
 * Every button is a quiet one: this section is a list of places, not an action,
 * so it spends none of the screen's one filled control. Signed out reads the
 * same rows; the web asks to sign in itself and keeps the destination.
 */
const DESTINATIONS: ReadonlyArray<{ link: WebLinkName; label: MessageKey; detail: MessageKey }> = [
  { link: 'aiContext', label: 'extension.web.aiContext', detail: 'extension.web.aiContextDetail' },
  { link: 'glossary', label: 'extension.web.glossary', detail: 'extension.web.glossaryDetail' },
  { link: 'history', label: 'extension.web.history', detail: 'extension.web.historyDetail' },
  { link: 'team', label: 'extension.web.team', detail: 'extension.web.teamDetail' },
  { link: 'billing', label: 'extension.web.billing', detail: 'extension.web.billingDetail' },
  { link: 'profile', label: 'extension.web.profile', detail: 'extension.web.profileDetail' },
];

export function OnTheWebSection() {
  return (
    <SettingsGroup id="on-the-web">
      {DESTINATIONS.map(({ link, label, detail }) => (
        <SettingsRow key={link} label={t(label)} note={t(detail)}>
          <Button
            id={`web-${link}`}
            variant="outline"
            size="sm"
            aria-label={t('extension.web.opensInNewTab', { label: t(label) })}
            onClick={() => openWebLinkFromClick(link)}
          >
            {t('extension.web.open')}
            <ExternalLinkIcon />
          </Button>
        </SettingsRow>
      ))}
    </SettingsGroup>
  );
}

/** The "leaves this page" mark. Inline: the extension carries no icon library. */
export function ExternalLinkIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}
