import { BrandMark, BrandWordmark, StatusIndicator, type StatusTone } from '@chatofy/ui/react';
import { PopupFooter } from './popup-footer';
import { CapturingState, ReadyState } from './popup-meeting-states';
import { SetupState, UnavailableState } from './popup-guidance-states';
import type { PopupView } from './popup-view';
import { UpdateNotice } from './update-notice';
import { useElapsed } from './use-elapsed';
import { usePopup } from './use-popup';
import { intlLocale, t } from '../../src/i18n';

// Before the first render, so a screen reader announces the popup in the
// language its words are in.
document.documentElement.lang = intlLocale;

/**
 * The popup: one job per state, and it never scrolls.
 *
 * Which state is `popup-view.ts`. This file is the frame they share — the
 * header with the state as a chip, the update notice, and the footer with the
 * credits and the way to Settings. Every setting the popup used to hold lives on
 * the Settings page now; what is left here is what starting on THIS tab needs.
 *
 * While storage or the worker has not answered, the body is empty rather than a
 * guess: a Start button painted before setup is known is a capture offered to
 * someone who has not read the recording notice.
 */
export function Popup() {
  const popup = usePopup();
  const { view } = popup;
  const elapsed = useElapsed(popup.overlay?.capturing ? popup.overlay.capturingSince : undefined);
  const chip = chipOf(view, elapsed);
  const failure = popup.transient ?? ('failure' in view ? view.failure : undefined);

  return (
    <>
      <header
        id="chrome"
        className="border-hairline flex flex-none items-center gap-2 border-b px-4 py-3"
      >
        {/* The outlined wordmark: the popup ships Be Vietnam Pro only, so the
            serif reaches it as a path rather than as a second font pipeline. */}
        <strong className="flex flex-1 items-center gap-1.5">
          <BrandMark size={20} />
          <BrandWordmark height={22} />
        </strong>
        {chip ? (
          <StatusIndicator
            tone={chip.tone}
            label={chip.label}
            className="border-hairline bg-secondary text-hint flex-none rounded-full border px-2.5 py-1"
          />
        ) : null}
      </header>

      <UpdateNotice />

      <main id="state" data-state={view.kind} className="flex flex-col gap-3 px-4 py-3">
        {view.kind === 'ready' ? <ReadyState popup={popup} site={view.site} /> : null}
        {view.kind === 'capturing' ? (
          <CapturingState popup={popup} elsewhere={view.elsewhere} />
        ) : null}
        {view.kind === 'unavailable' ? (
          <UnavailableState reason={view.reason} site={view.site} />
        ) : null}
        {view.kind === 'setup' ? <SetupState step={view.step} /> : null}
        {/* The one place a failure or a refused Start is said: a line, not a
            box, so it costs the height of its words. Announced, because it can
            arrive while the popup is open. */}
        {failure ? (
          <p id="status" role="alert" className="text-destructive text-hint">
            {failure}
          </p>
        ) : null}
      </main>

      {view.kind === 'pending' || view.kind === 'setup' ? null : (
        <PopupFooter apiBaseUrl={popup.signedIn ? popup.settings?.apiBaseUrl : undefined} />
      )}
    </>
  );
}

/** The header chip: what state this is, in a word. None while there is no state yet. */
function chipOf(
  view: PopupView,
  elapsed: string | undefined,
): { tone: StatusTone; label: string } | null {
  switch (view.kind) {
    case 'ready':
      return { tone: 'idle', label: t('extension.popup.chipReady') };
    case 'capturing':
      return {
        tone: 'live',
        label: elapsed
          ? `${t('extension.popup.chipTranslating')} · ${elapsed}`
          : t('extension.popup.chipTranslating'),
      };
    case 'unavailable':
      return {
        tone: 'idle',
        label:
          view.reason === 'siteOff'
            ? t('extension.popup.chipOff')
            : t('extension.popup.chipNotOnCall'),
      };
    case 'setup':
    case 'pending':
      return null;
  }
}
