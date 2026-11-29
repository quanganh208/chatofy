import { describe, expect, it } from 'vitest';
import { popupView, type PopupViewInput } from '../entrypoints/popup/popup-view';
import { DEFAULT_SITE_ENABLEMENT } from './site-enablement';
import { meetingSiteOf, supportOf } from './supported-meeting-url';
import { t } from './i18n';
import type { OverlayState } from './messages';
import type { SetupProgress } from './setup-progress';

/**
 * Which state the popup is in. The order of the checks is the safety rule, so
 * every case here is a pair of facts that could each claim the screen.
 */

const MEET = 'https://meet.google.com/abc-defg-hij';
const DONE: SetupProgress = {
  noticeSeen: true,
  signedIn: true,
  microphoneDecided: false,
  defaultsChosen: false,
};
const IDLE: OverlayState = { capturing: false, lines: [], outbound: 'off', errors: {} };
const RUNNING: OverlayState = { ...IDLE, capturing: true, outbound: 'off' };

const tabAt = (url: string | undefined) => ({ support: supportOf(url), site: meetingSiteOf(url) });

const view = (input: Partial<PopupViewInput> = {}) =>
  popupView({
    progress: DONE,
    captureKnown: true,
    overlay: IDLE,
    tab: tabAt(MEET),
    enablement: DEFAULT_SITE_ENABLEMENT,
    ...input,
  });

describe('popupView', () => {
  it('is ready on a meeting tab once setup is done', () => {
    expect(view()).toEqual({ kind: 'ready', site: 'meet.google.com' });
  });

  describe('shows nothing while a fact it needs is unanswered', () => {
    it('storage has not answered about setup', () => {
      expect(view({ progress: undefined })).toEqual({ kind: 'pending' });
    });

    it('the worker has not said whether a capture is running', () => {
      expect(view({ captureKnown: false })).toEqual({ kind: 'pending' });
      // Even with a capturing overlay in hand: it is not the worker's answer yet.
      expect(view({ captureKnown: false, overlay: RUNNING })).toEqual({ kind: 'pending' });
    });

    it('the tab has not been read', () => {
      expect(view({ tab: undefined })).toEqual({ kind: 'pending' });
    });
  });

  describe('setup incomplete', () => {
    it('names the recording notice first, and offers no Start', () => {
      const result = view({ progress: { ...DONE, noticeSeen: false, signedIn: false } });
      expect(result).toEqual({ kind: 'setup', step: 'notice' });
    });

    it('names the sign-in once the notice is read', () => {
      expect(view({ progress: { ...DONE, signedIn: false } })).toEqual({
        kind: 'setup',
        step: 'signIn',
      });
    });

    it('outranks every tab state', () => {
      for (const url of [MEET, 'https://example.com/', 'https://us02web.zoom.us/j/1', undefined]) {
        expect(view({ progress: { ...DONE, signedIn: false }, tab: tabAt(url) }).kind).toBe(
          'setup',
        );
      }
    });

    it('does not wait for the optional steps', () => {
      expect(
        view({ progress: { ...DONE, microphoneDecided: false, defaultsChosen: false } }).kind,
      ).toBe('ready');
    });
  });

  describe('a running capture', () => {
    it('is stoppable from any tab', () => {
      for (const url of [MEET, 'https://example.com/', undefined]) {
        expect(view({ overlay: RUNNING, tab: tabAt(url) }).kind).toBe('capturing');
      }
    });

    it('is stoppable even with setup incomplete or storage unanswered', () => {
      expect(view({ overlay: RUNNING, progress: { ...DONE, signedIn: false } }).kind).toBe(
        'capturing',
      );
      expect(view({ overlay: RUNNING, progress: undefined }).kind).toBe('capturing');
    });

    it('is stoppable on a platform switched off meanwhile', () => {
      const enablement = { enabled: true, disabledSites: ['meet.google.com' as const] };
      expect(view({ overlay: RUNNING, enablement }).kind).toBe('capturing');
    });

    it('carries the first failure', () => {
      expect(view({ overlay: { ...RUNNING, errors: { inbound: 'dropped' } } })).toEqual({
        kind: 'capturing',
        elsewhere: false,
        failure: t('extension.status.meetingAudioError', { error: 'dropped' }),
      });
    });

    it('says when the captured call is in another tab, and not otherwise', () => {
      expect(view({ overlay: RUNNING, captureElsewhere: true })).toEqual({
        kind: 'capturing',
        elsewhere: true,
      });
      expect(view({ overlay: RUNNING })).toEqual({ kind: 'capturing', elsewhere: false });
    });
  });

  describe('a tab Start would be refused on', () => {
    it('is not a call', () => {
      expect(view({ tab: tabAt('https://example.com/') })).toEqual({
        kind: 'unavailable',
        reason: 'notMeeting',
        site: undefined,
      });
      expect(view({ tab: tabAt(undefined) })).toMatchObject({ reason: 'notMeeting' });
    });

    it('is Zoom outside its web client', () => {
      expect(view({ tab: tabAt('https://us02web.zoom.us/j/123') })).toEqual({
        kind: 'unavailable',
        reason: 'zoomDesktop',
        site: 'zoom.us',
      });
    });

    it('is a platform the reader switched off', () => {
      const enablement = { enabled: true, disabledSites: ['meet.google.com' as const] };
      expect(view({ enablement })).toEqual({
        kind: 'unavailable',
        reason: 'siteOff',
        site: 'meet.google.com',
      });
    });

    it('is any call page while Chatofy is off everywhere', () => {
      expect(view({ enablement: { enabled: false, disabledSites: [] } })).toMatchObject({
        reason: 'siteOff',
      });
    });

    it('answers a switched-off Zoom with the switch, not the client', () => {
      const enablement = { enabled: true, disabledSites: ['zoom.us' as const] };
      expect(view({ enablement, tab: tabAt('https://us02web.zoom.us/j/123') })).toMatchObject({
        reason: 'siteOff',
      });
    });
  });

  describe('capture errors after a capture ended', () => {
    it('shows the failure beside Start', () => {
      expect(view({ overlay: { ...IDLE, errors: { capture: 'The call tab closed.' } } })).toEqual({
        kind: 'ready',
        site: 'meet.google.com',
        failure: 'The call tab closed.',
      });
    });

    it('shows it on a refused tab too', () => {
      expect(
        view({
          tab: tabAt('https://example.com/'),
          overlay: { ...IDLE, errors: { relay: 'tab lost' } },
        }),
      ).toMatchObject({
        kind: 'unavailable',
        failure: t('extension.status.microphoneError', { error: 'tab lost' }),
      });
    });

    it('is not shown in the setup state, which has its own one step', () => {
      expect(
        view({
          progress: { ...DONE, signedIn: false },
          overlay: { ...IDLE, errors: { capture: 'x' } },
        }),
      ).toEqual({ kind: 'setup', step: 'signIn' });
    });
  });
});
