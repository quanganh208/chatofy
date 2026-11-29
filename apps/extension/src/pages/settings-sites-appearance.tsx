import { Switch, ThemeToggle } from '@chatofy/ui/react';
import { t } from '../i18n';
import { runsOn, withSiteEnabled, type SiteEnablement } from '../site-enablement';
import { SUPPORTED_MEETINGS } from '../supported-meeting-url';
import type { ThemeChoice } from '../theme';
import { SettingsGroup, SettingsRow } from './settings-group';
import { InterfaceLanguageRow } from './settings-interface-language';

// Built from the theme names rather than spelled out: a literal `dark:` key here
// reads as a Tailwind `dark:` utility to the skin guard, which bans those here.
// Built on render, so the words follow the current interface language.
function themeLabels() {
  return {
    ...(Object.fromEntries(
      (['light', 'dark', 'system'] as const).map((theme) => [theme, t(`common.theme.${theme}`)]),
    ) as Record<ThemeChoice, string>),
    group: t('common.theme.label'),
  };
}

/**
 * Where Chatofy is allowed to act: a master switch, then each platform.
 *
 * All three platforms are always listed. The rows are built from
 * `SUPPORTED_MEETINGS` so they cannot drift from the patterns the extension
 * actually matches, and each carries the qualification that matters — Zoom means
 * the web client, Facebook includes Messenger. The labels read as "on", like the
 * master switch above them: a pair where one is an opt-in and the other an opt-out
 * is a pair someone reads backwards.
 *
 * Its own store and write path (`site-enablement.ts`), never the worker's
 * `settings` message, which would reopen a running capture for a change about a
 * different platform.
 */
export function SitesSection({
  enablement,
  onChange,
}: {
  enablement: SiteEnablement;
  onChange: (next: SiteEnablement) => void;
}) {
  return (
    // Untitled: the section's own heading already names it.
    <SettingsGroup>
      <SettingsRow label={t('extension.settings.enableOnMeetings')} htmlFor="run-enabled">
        <Switch
          id="run-enabled"
          checked={enablement.enabled}
          onCheckedChange={(enabled) => onChange({ ...enablement, enabled })}
        />
      </SettingsRow>
      {SUPPORTED_MEETINGS.map((meeting) => (
        <SettingsRow
          key={meeting.site}
          label={meeting.name}
          note={meeting.detail()}
          htmlFor={`run-${meeting.site}`}
          inline
        >
          <Switch
            id={`run-${meeting.site}`}
            checked={runsOn(enablement, meeting.site)}
            // Nothing to say about one platform while Chatofy is off everywhere.
            disabled={!enablement.enabled}
            onCheckedChange={(on) => onChange(withSiteEnabled(enablement, meeting.site, on))}
          />
        </SettingsRow>
      ))}
    </SettingsGroup>
  );
}

/**
 * The language the extension speaks, then light, dark, or the machine's. Both are
 * the account's choices, so they follow the reader to web.
 */
export function AppearanceSection({
  theme,
  onChange,
}: {
  theme: ThemeChoice | undefined;
  onChange: (choice: ThemeChoice) => void;
}) {
  return (
    <SettingsGroup>
      <InterfaceLanguageRow />
      <SettingsRow label={t('common.theme.label')}>
        <ThemeToggle value={theme} onChange={onChange} labels={themeLabels()} className="w-fit" />
      </SettingsRow>
    </SettingsGroup>
  );
}
