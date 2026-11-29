import { Alert, AlertDescription, Button, Label, Switch } from '@chatofy/ui/react';
import { locale, t } from '../../src/i18n';
import { SpeakerLanguagePicker } from '../../src/pages/speaker-language-picker';
import { firstRunPair } from '../../src/speaker-languages';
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
  const outbound = settings?.outbound ?? false;
  return (
    <>
      <CallLine url={popup.url} site={site} />

      <SpeakerLanguagePicker
        pair={settings?.languagePair ?? firstRunPair(locale)}
        outbound={outbound}
        disabled={!settings}
        size="sm"
        onChange={actions.changePair}
        note={
          popup.roomHint ? (
            <p id="room-hint" className="m-0">
              {popup.roomHint === 'restored'
                ? t('extension.popup.roomPairRestored')
                : t('extension.popup.roomPairRemembered')}
            </p>
          ) : undefined
        }
      />

      {/* The user's own leg, beside the line it turns on. A switch is a
          readout of a state, not the screen's action, so Start stays the one
          filled control. */}
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="outbound" className="text-body font-medium">
          {t('extension.settings.outbound')}
        </Label>
        <Switch
          id="outbound"
          checked={outbound}
          disabled={!settings}
          onCheckedChange={actions.setOutbound}
        />
      </div>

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
 * The outbound leg is switched on but Chrome has not granted the microphone:
 * until it does, nothing the reader says is translated, which is worth saying
 * before Start rather than after a silent call. One row, the words beside the
 * way out, because the popup has no height to spare and never scrolls.
 */
function MicrophoneNotice({ popup }: { popup: PopupModel }) {
  if (!popup.microphoneNeeded) return null;
  return (
    <Alert variant="warning" className="px-3 py-2">
      <AlertDescription className="text-hint flex items-center gap-3">
        <span className="min-w-0 flex-1">{t('extension.popup.microphoneNeeded')}</span>
        <Button
          id="mic-allow"
          size="sm"
          variant="outline"
          className="flex-none"
          onClick={popup.actions.allowMicrophone}
          // The verb alone: the sentence beside it already names the microphone.
        >
          {t('extension.popup.allowMicrophone')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
