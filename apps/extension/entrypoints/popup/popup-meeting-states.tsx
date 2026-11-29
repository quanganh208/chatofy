import { Alert, AlertDescription, Button, LanguagePairPicker } from '@chatofy/ui/react';
import { representablePair, type SessionLanguagePair } from '@chatofy/types';
import { t } from '../../src/i18n';
import { detectOption, languageName, pairLabels } from '../../src/pages/capture-choice-labels';
import { DEFAULT_CAPTURE_PAIR } from '../../src/settings';
import { meetingSiteName, meetingSiteOf, type MeetingSite } from '../../src/supported-meeting-url';
import { capturingDetail } from './popup-status';
import { showTranslationPanel } from './show-translation-panel';
import type { PopupModel } from './use-popup';

/**
 * The two states on a call: ready to start, and translating.
 *
 * Each spends its one filled control on the action — Start in the accent, Stop
 * in live red (which is not the accent, but is the only filled control on that
 * screen either way). Everything else here is a readout or an outline.
 */

/** "meet.google.com/abc-defg-hij": the call's address without the scheme or query. */
function displayUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname === '/' ? '' : parsed.pathname}`;
  } catch {
    return url;
  }
}

/**
 * The call this popup is over, on one line: its name, then its address
 * truncated, since a long meeting URL is not worth a second row.
 */
function CallLine({ url, site }: { url: string; site: MeetingSite | undefined }) {
  return (
    <p className="text-prose flex min-w-0 items-baseline gap-1.5">
      <span className="text-foreground flex-none font-semibold">
        {site ? meetingSiteName(site) : displayUrl(url)}
      </span>
      <span id="site-url" className="text-muted-foreground text-hint truncate" title={url}>
        {displayUrl(url)}
      </span>
    </p>
  );
}

export function ReadyState({ popup, site }: { popup: PopupModel; site: MeetingSite | undefined }) {
  const { settings, actions } = popup;
  const pair = settings?.languagePair ?? DEFAULT_CAPTURE_PAIR;
  const detect = detectOption(pair.target);
  return (
    <>
      <CallLine url={popup.url} site={site} />

      {/* The shared picker's words, which default to English without these. */}
      <LanguagePairPicker<SessionLanguagePair>
        value={pair}
        disabled={!settings}
        labels={pairLabels()}
        nameLanguage={languageName}
        // The closed field shows the term itself ("Auto-detect", "Tự nhận diện",
        // "自动检测"), never a second name for it; no split of the popup's 288 px
        // row fits it beside a target name, so the two sides stack.
        detectOption={detect && { ...detect, short: t('extension.overlay.detectShort') }}
        stacked
        // A pick the server cannot honour becomes a declared pair, as on web.
        onChange={(pair) => actions.changePair(representablePair(pair))}
      />

      <MicrophoneNotice popup={popup} />

      <Button id="toggle" size="lg" className="w-full" onClick={actions.toggleCapture}>
        {t('extension.popup.start')}
      </Button>
    </>
  );
}

/**
 * Over the captured tab: the call's name, as the ready state shows it, and a
 * line only when the outbound leg has something to promise. Over another tab:
 * where the call is instead, and the outline button says it goes there.
 */
export function CapturingState({ popup, elsewhere }: { popup: PopupModel; elsewhere: boolean }) {
  const detail = capturingDetail(popup.overlay, elsewhere);
  return (
    <>
      {elsewhere ? null : <CallLine url={popup.url} site={meetingSiteOf(popup.url)} />}
      {detail ? (
        <p id="capture-detail" className="text-prose text-foreground">
          {detail}
        </p>
      ) : null}

      <MicrophoneNotice popup={popup} />

      <Button
        id="show-panel"
        variant="outline"
        className="w-full"
        // Focuses the captured call's tab, which closes this popup; a failure is
        // a tab that closed meanwhile, and there is nothing left to show then.
        onClick={() =>
          void showTranslationPanel().catch((error: unknown) =>
            console.warn('[chatofy] could not show the translation panel', error),
          )
        }
      >
        {elsewhere ? t('extension.popup.goToCall') : t('extension.popup.showPanel')}
      </Button>

      {/* Stop is always available, whatever tab this popup is over: a capture
          that a reload or a tab switch left running must stay stoppable. */}
      <Button
        id="toggle"
        variant="live"
        size="lg"
        className="w-full"
        onClick={popup.actions.toggleCapture}
      >
        {t('extension.popup.stop')}
      </Button>
    </>
  );
}

/**
 * The outbound leg is switched on (in Settings) but Chrome has not granted the
 * microphone: until it does, nothing the reader says is translated, which is
 * worth saying before Start rather than after a silent call.
 */
function MicrophoneNotice({ popup }: { popup: PopupModel }) {
  if (!popup.microphoneNeeded) return null;
  return (
    <Alert variant="warning" className="py-2.5">
      <AlertDescription className="flex flex-col items-start gap-2">
        {t('extension.popup.microphoneNeeded')}
        <Button id="mic-allow" size="sm" variant="outline" onClick={popup.actions.allowMicrophone}>
          {t('extension.settings.allowMicrophone')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
