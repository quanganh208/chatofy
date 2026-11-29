import { Alert, AlertDescription, Button } from '@chatofy/ui/react';
import type { MessageKey } from '@chatofy/i18n';
import { t } from '../../src/i18n';
import { OPTIONS_PAGE, openExtensionPage } from '../../src/extension-page-tab';
import { openWelcome, type SetupStep } from '../../src/setup-progress';
import {
  SUPPORTED_MEETINGS,
  meetingSiteName,
  type MeetingSite,
} from '../../src/supported-meeting-url';
import type { UnavailableReason } from './popup-view';

/**
 * The two states with no capture to start here, each saying the next step
 * instead of showing a greyed-out Start: not on a call (or the reader turned
 * Chatofy off for this one), and setup still open.
 */

/**
 * Where each platform's Open goes: the page a call starts from. Zoom's join page
 * offers "Join from your browser", which is the web client Chatofy can hear.
 */
const OPEN_URL: Record<MeetingSite, string> = {
  'meet.google.com': 'https://meet.google.com/',
  'zoom.us': 'https://zoom.us/join',
  'facebook.com': 'https://www.facebook.com/messages/',
};

/** The settings section the per-site switches live in, as `options.html#sites`. */
const SITES_SECTION = 'sites';

const logFailure = (what: string) => (error: unknown) =>
  console.warn(`[chatofy] could not open ${what}`, error);

export function UnavailableState({
  reason,
  site,
}: {
  reason: UnavailableReason;
  site: MeetingSite | undefined;
}) {
  if (reason === 'siteOff' && site) {
    return (
      <>
        <div className="flex flex-col gap-1">
          <p className="text-body text-foreground font-semibold">
            {t('extension.status.offOn', { site: meetingSiteName(site) })}
          </p>
          <p className="text-muted-foreground text-hint">{t('extension.popup.siteOffBody')}</p>
        </div>
        <Button
          id="open-site-settings"
          className="w-full"
          onClick={() =>
            void openExtensionPage(OPTIONS_PAGE, SITES_SECTION).catch(logFailure('Settings'))
          }
        >
          {t('extension.popup.openSiteSettings')}
        </Button>
      </>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="text-body text-foreground font-semibold">
          {t('extension.popup.openCallTitle')}
        </p>
        {/* A Zoom page that is not the web client is the one case with a
            nameable fix, so it takes the sentence's place as a notice. */}
        {reason === 'zoomDesktop' ? null : (
          <p className="text-muted-foreground text-hint">{t('extension.popup.openCallBody')}</p>
        )}
      </div>

      {reason === 'zoomDesktop' ? (
        <Alert id="zoom-desktop" variant="warning" className="py-2.5">
          <AlertDescription>{t('extension.popup.zoomDesktop')}</AlertDescription>
        </Alert>
      ) : null}

      {/* A list on the page ground, not cards: rows to pick from, built from
          `SUPPORTED_MEETINGS` so it cannot drift from what the extension matches. */}
      <ul
        id="platforms"
        className="border-hairline divide-hairline flex flex-col divide-y rounded-md border"
      >
        {SUPPORTED_MEETINGS.map((meeting) => (
          <li key={meeting.site} className="flex items-center gap-2 py-1.5 pr-1.5 pl-3">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-prose text-foreground">{meeting.name}</span>
              <span className="text-muted-foreground text-hint">{meeting.detail}</span>
            </span>
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('extension.popup.openPlatformLabel', { name: meeting.name })}
              onClick={() =>
                void chrome.tabs
                  .create({ url: OPEN_URL[meeting.site] })
                  .catch(logFailure(meeting.name))
              }
            >
              {t('extension.popup.openPlatform')}
            </Button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The step's name as it reads mid-sentence: "1 more step before you can start: sign in." */
const STEP_NAME: Record<SetupStep, MessageKey> = {
  notice: 'extension.popup.setupStepNotice',
  signIn: 'extension.popup.setupStepSignIn',
  microphone: 'extension.popup.setupStepMicrophone',
  defaults: 'extension.popup.setupStepDefaults',
};

/**
 * Setup is not finished: the step that is left, and one way back to it.
 *
 * No Start here, disabled or otherwise. The recording notice and the sign-in
 * both live on the welcome page now, and a capture before either is exactly
 * what this state exists to prevent.
 */
export function SetupState({ step }: { step: SetupStep }) {
  return (
    <>
      <Alert id="setup-remaining" variant="warning" className="py-2.5">
        <AlertDescription>
          {t('extension.popup.setupRemaining', { step: t(STEP_NAME[step]) })}
        </AlertDescription>
      </Alert>
      <Button
        id="continue-setup"
        size="lg"
        className="w-full"
        onClick={() => void openWelcome(step).catch(logFailure('the welcome page'))}
      >
        {t('extension.popup.continueSetup')}
      </Button>
      <p className="text-muted-foreground text-hint">{t('extension.popup.continueSetupHint')}</p>
    </>
  );
}
