import { useCallback, useEffect, useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@chatofy/ui/react';
import { signOut as endSession } from '../access-token';
import { t } from '../i18n';
import { loadSiteEnablement, saveSiteEnablement, type SiteEnablement } from '../site-enablement';
import { PageHeading } from './page-frame';
import { AccountSection, AboutSection } from './settings-account-about';
import { AppearanceSection, SitesSection } from './settings-sites-appearance';
import { AudioSection, TranslationSection } from './settings-translation-audio';
import { followSiteEnablement } from './storage-follow';
import { useAccountSettings } from './use-account-settings';
import { useWebSignIn } from './use-web-sign-in';

/**
 * The settings page's body: a section nav on the left, one section beside it.
 *
 * Everything the popup's scrolling settings pane held lives here now, regrouped:
 * the pair and the AI Context under Translation; the voice, "also translate what I
 * say" and the three mic switches under Audio; where Chatofy runs under Sites; the
 * credits and sign-out under Account; the theme under Appearance; the version and
 * the update notice under About. Two things the popup said about the tab it was
 * opened over — why that tab cannot be captured, and which platform row is "this
 * tab" — stay with the popup: this page is not over a tab.
 *
 * Each section is a link (`options.html#audio`), so the popup can open the page at
 * the one it means and Back is not needed to get between them.
 */

export const SETTINGS_SECTIONS = [
  'translation',
  'audio',
  'sites',
  'account',
  'appearance',
  'about',
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

const SECTION_LABEL: Record<SettingsSection, string> = {
  translation: t('extension.options.translation'),
  audio: t('extension.options.audio'),
  sites: t('extension.options.sites'),
  account: t('extension.options.account'),
  appearance: t('extension.settings.appearance'),
  about: t('extension.options.about'),
};

export function sectionFromHash(hash: string): SettingsSection {
  const name = hash.replace(/^#/, '');
  return (SETTINGS_SECTIONS as readonly string[]).includes(name)
    ? (name as SettingsSection)
    : 'translation';
}

const IDLE: SiteEnablement = { enabled: true, disabledSites: [] };

export function SettingsPane() {
  const signIn = useWebSignIn();
  const account = useAccountSettings(signIn.signedIn);
  const [section, setSection] = useState(() => sectionFromHash(location.hash));
  const [enablement, setEnablement] = useState<SiteEnablement>(IDLE);

  useEffect(() => {
    const onHash = () => setSection(sectionFromHash(location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    void loadSiteEnablement().then(setEnablement);
    return followSiteEnablement(setEnablement);
  }, []);

  const choose = useCallback((next: string) => {
    const chosen = sectionFromHash(next);
    setSection(chosen);
    history.replaceState(null, '', `#${chosen}`);
  }, []);

  const persistEnablement = useCallback((next: SiteEnablement) => {
    setEnablement(next);
    void saveSiteEnablement(next);
  }, []);

  const { disposeStore, settings } = account;
  const signOut = useCallback(() => {
    void (async () => {
      // Told to the API as well as forgotten here, and the store goes first so
      // nothing it holds is written back after the tokens' own clean-up. A capture
      // already running keeps its socket, so it is stopped rather than left
      // running under an identity this machine no longer holds.
      await disposeStore();
      await endSession(settings?.apiBaseUrl);
      await chrome.runtime.sendMessage({ to: 'worker', type: 'stop' }).catch(() => undefined);
    })();
  }, [disposeStore, settings?.apiBaseUrl]);

  return (
    <Tabs
      id="settings"
      orientation="vertical"
      value={section}
      onValueChange={choose}
      className="flex-col gap-8 md:flex-row"
    >
      <TabsList
        variant="line"
        aria-label={t('extension.options.sections')}
        className="w-full shrink-0 items-stretch md:w-52"
      >
        {/* The active bar on the label's left edge. The shared trigger draws it
            on the right, which in a 208 px column put it up to 150 px from a
            short label, where it read as a broken divider. */}
        {SETTINGS_SECTIONS.map((name) => (
          <TabsTrigger
            key={name}
            value={name}
            className="h-9 px-3 group-data-[orientation=vertical]/tabs:after:right-auto group-data-[orientation=vertical]/tabs:after:left-0"
          >
            {SECTION_LABEL[name]}
          </TabsTrigger>
        ))}
      </TabsList>

      {SETTINGS_SECTIONS.map((name) => (
        <TabsContent key={name} value={name} className="flex min-w-0 flex-1 flex-col gap-6">
          <PageHeading>{SECTION_LABEL[name]}</PageHeading>
          {name === 'translation' ? (
            <TranslationSection account={account} signedIn={signIn.signedIn === true} />
          ) : null}
          {name === 'audio' ? <AudioSection account={account} /> : null}
          {name === 'sites' ? (
            <SitesSection enablement={enablement} onChange={persistEnablement} />
          ) : null}
          {name === 'account' ? (
            <AccountSection signIn={signIn} apiBaseUrl={settings?.apiBaseUrl} onSignOut={signOut} />
          ) : null}
          {name === 'appearance' ? (
            <AppearanceSection theme={account.theme} onChange={account.setTheme} />
          ) : null}
          {name === 'about' ? <AboutSection /> : null}
        </TabsContent>
      ))}
    </Tabs>
  );
}
