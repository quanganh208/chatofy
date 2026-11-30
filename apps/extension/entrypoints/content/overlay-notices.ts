import { languageNameForSentence } from '@chatofy/i18n';
import type { SessionLanguagePair } from '@chatofy/types';
import type { LanguageMismatchHint, OverlayState } from '../../src/messages';
import { locale, t } from '../../src/i18n';
import { offersSignIn } from '../../src/overlay-sign-in';
import {
  canDetectOtherFor,
  speakersOf,
  speakerSummaryOf,
  withOtherLanguage,
} from '../../src/speaker-languages';

type Tone = 'error' | 'warning' | 'info';

interface NoticeAction {
  label: string;
  run: () => void;
  /** A fuller accessible name than the visible verb. */
  name?: string;
  /**
   * Drawn as an outline rather than in the accent. The panel spends its one
   * accent on Start (or the sign-in, or a hint's switch while Stop is red); an
   * action beside an accent-filled Start must not be a second one.
   */
  quiet?: boolean;
}

interface Notice {
  tone: Tone;
  text: string;
  actions?: NoticeAction[];
}

/** What the strip's actions ask of the worker. */
export interface OverlayNoticeActions {
  signIn: () => void;
  /** Run the call on this pair: the mismatch hint's switch. */
  callPair: (pair: SessionLanguagePair) => void;
  dismissMismatch: () => void;
  allowMicrophone: () => void;
}

const hintKey = (hint: LanguageMismatchHint) =>
  `${hint.detected}:${hint.languagePair.source}:${hint.languagePair.target}`;

/**
 * What the outbound leg is doing, in words that name the next step.
 *
 * The unpatched case is the one worth spelling out. A page that was already open
 * when the patch was switched on cannot be given it retroactively, and the fix is
 * two steps rather than one: reloading throws away the `activeTab` grant that
 * `tabCapture` needs, so the Start button will not work afterwards and the user
 * has to invoke the extension through Chrome's own UI again. Saying only "reload"
 * would walk them into that — and it is why there is no one-click reload here:
 * reloading a meeting page also drops the reader out of the call.
 */
function outboundNotice(state: OverlayState): Notice {
  if (state.outbound === 'sending') {
    return { tone: 'info', text: t('extension.overlay.outboundSending') };
  }
  if (state.outbound === 'muted') {
    return { tone: 'warning', text: t('extension.overlay.outboundMuted') };
  }
  if (state.patched === false) {
    return {
      tone: 'warning',
      text: state.shortcut
        ? t('extension.overlay.outboundUnpatchedShortcut', { shortcut: state.shortcut })
        : t('extension.overlay.outboundUnpatchedMenu'),
    };
  }
  return { tone: 'info', text: t('extension.overlay.outboundForYou') };
}

/**
 * Everything the panel has to tell the reader, as one strip under the title bar.
 *
 * One line per failing leg, kept from the overlay this replaces: a single line
 * cannot say that the meeting is being translated fine while nothing the user
 * says reaches anyone. The two microphone failures are separate lines too —
 * `outbound` (the offscreen leg) and `relay` (the worker's hand-off into the
 * page) recover independently.
 *
 * A notice carries its fix where there is one the overlay can perform. Signed
 * out, that is the sign-in, and it is the panel's one filled action. The others
 * are fixed somewhere the overlay cannot reach — the meeting's own mute button,
 * a reload that would end the call — so they say what to do instead.
 */
export class OverlayNotices {
  readonly element: HTMLDivElement;
  /**
   * A hint the reader just answered, kept off the strip until the worker's
   * state stops carrying it: renders still on their way would otherwise bring
   * it back for a moment after the click.
   */
  private answeredHint: string | undefined;

  constructor(private readonly act: OverlayNoticeActions) {
    this.element = document.createElement('div');
    this.element.className = 'strip';
    // Hidden until a state says otherwise: this script runs on every meeting page,
    // and a render only arrives once the worker answers.
    this.element.hidden = true;
  }

  /** What was last drawn, so an unchanged strip is not rebuilt. */
  private drawn = '';
  /** The state last rendered, redrawn when an answered hint has to leave at once. */
  private last: OverlayState | undefined;

  render(state: OverlayState): void {
    this.last = state;
    const notices = this.collect(state);
    // Renders arrive with every transcript update. Rebuilding an unchanged strip
    // would re-announce its alerts each time and drop focus from its button.
    const key = JSON.stringify(
      notices.map(({ tone, text, actions }) => [tone, text, actions?.map((a) => a.label)]),
    );
    if (key === this.drawn) return;
    this.drawn = key;
    this.element.hidden = notices.length === 0;
    this.element.replaceChildren();
    for (const notice of notices) {
      const row = document.createElement('div');
      row.className = `notice ${notice.tone}`;
      // Errors interrupt; the rest wait their turn.
      row.setAttribute('role', notice.tone === 'error' ? 'alert' : 'status');
      const text = document.createElement('span');
      text.className = 'notice-text';
      text.textContent = notice.text;
      row.append(text);
      if (notice.actions?.length) {
        const actions = document.createElement('span');
        actions.className = 'notice-actions';
        for (const action of notice.actions) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = action.quiet ? 'notice-action quiet' : 'notice-action';
          button.textContent = action.label;
          if (action.name) button.setAttribute('aria-label', action.name);
          button.addEventListener('click', action.run);
          actions.append(button);
        }
        row.append(actions);
      }
      this.element.append(row);
    }
  }

  private collect(state: OverlayState): Notice[] {
    const notices: Notice[] = [];
    const signIn = offersSignIn(state);
    if (signIn) {
      notices.push({
        tone: 'info',
        text: t('extension.overlay.signInPrompt'),
        actions: [{ label: t('extension.signIn.openWeb'), run: this.act.signIn }],
      });
    }
    // A capture that ended for want of a session says "sign in first", and the
    // sign-in notice is already saying it with a button. One message, not two.
    const saidByPrompt = signIn && state.errors.capture === t('extension.error.signInFirst');
    if (state.errors.capture && !saidByPrompt) {
      notices.push({ tone: 'error', text: state.errors.capture });
    }
    if (state.errors.inbound) {
      notices.push({
        tone: 'error',
        text: t('extension.status.meetingAudioError', { error: state.errors.inbound }),
      });
    }
    // Both of these are about the user's microphone, from two different writers:
    // the offscreen document's leg, and the worker's relay into the page. Both
    // lines show when both fail, because each clears on its own recovery.
    for (const error of [state.errors.outbound, state.errors.relay]) {
      if (error) {
        notices.push({ tone: 'error', text: t('extension.status.microphoneError', { error }) });
      }
    }
    const microphone = this.microphoneNotice(state, signIn);
    if (microphone) notices.push(microphone);
    // Says what the other participants can actually hear.
    if (state.capturing && state.outbound !== 'off') notices.push(outboundNotice(state));
    const mismatch = this.mismatchNotice(state);
    if (mismatch) notices.push(mismatch);
    return notices;
  }

  /**
   * The reader's own leg is switched on and Chrome has not granted the
   * microphone: until it does, nothing they say is translated. Said with the way
   * out, as the popup says it, and before Start rather than after a silent call.
   * Quiet, because it sits beside an accent-filled Start.
   */
  private microphoneNotice(state: OverlayState, signIn: boolean): Notice | undefined {
    if (signIn || !state.settings?.outbound) return undefined;
    if (state.microphone === undefined || state.microphone === 'granted') return undefined;
    return {
      tone: 'warning',
      text: t('extension.popup.microphoneNeeded'),
      actions: [
        {
          label: t('extension.popup.allowMicrophone'),
          name: t('extension.settings.allowMicrophone'),
          run: this.act.allowMicrophone,
          quiet: true,
        },
      ],
    };
  }

  /**
   * The server's hint that the other people seem to speak another language than
   * the one picked for them. Never acted on by itself: Switch runs the call on
   * the pair with their side changed — the same change a pick in the directions
   * menu makes, so it is remembered for the room and the capture follows it —
   * and Dismiss puts it away for this pair for the rest of the capture.
   *
   * Switch takes the accent: the hint only shows while capturing, where Stop is
   * the recording red and the panel has no other filled control.
   */
  private mismatchNotice(state: OverlayState): Notice | undefined {
    const hint = state.capturing ? state.languageMismatch : undefined;
    if (!hint) {
      this.answeredHint = undefined;
      return undefined;
    }
    const key = hintKey(hint);
    if (key === this.answeredHint) return undefined;
    // The server hints only when their audio is in the pair's target — the
    // reader's own language. Making that their language would swap both sides
    // and take the reader's language away, so they move to auto-detect, which
    // keeps the reader's side and follows them in either language.
    const detect = canDetectOtherFor(speakersOf(hint.languagePair).me);
    const next = withOtherLanguage(hint.languagePair, detect ? 'detect' : hint.detected);
    const answer = (run: () => void) => () => {
      this.answeredHint = key;
      if (this.last) this.render(this.last);
      run();
    };
    return {
      tone: 'info',
      text: t(detect ? 'extension.overlay.mismatchDetect' : 'extension.overlay.mismatch', {
        language: languageNameForSentence(t, locale, hint.detected),
      }),
      actions: [
        {
          label: t('extension.overlay.mismatchSwitch'),
          name: `${t('extension.overlay.mismatchSwitch')}: ${speakerSummaryOf(next, t, locale)}`,
          run: answer(() => this.act.callPair(next)),
        },
        {
          label: t('extension.overlay.mismatchDismiss'),
          run: answer(this.act.dismissMismatch),
          quiet: true,
        },
      ],
    };
  }
}
