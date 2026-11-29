import type { OverlayState } from '../../src/messages';
import { t } from '../../src/i18n';
import { offersSignIn } from '../../src/overlay-sign-in';

type Tone = 'error' | 'warning' | 'info';

interface Notice {
  tone: Tone;
  text: string;
  action?: { label: string; run: () => void };
}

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

  constructor(private readonly signIn: () => void) {
    this.element = document.createElement('div');
    this.element.className = 'strip';
    // Hidden until a state says otherwise: this script runs on every meeting page,
    // and a render only arrives once the worker answers.
    this.element.hidden = true;
  }

  /** What was last drawn, so an unchanged strip is not rebuilt. */
  private drawn = '';

  render(state: OverlayState): void {
    const notices = this.collect(state);
    // Renders arrive with every transcript update. Rebuilding an unchanged strip
    // would re-announce its alerts each time and drop focus from its button.
    const key = JSON.stringify(
      notices.map(({ tone, text, action }) => [tone, text, action?.label]),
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
      if (notice.action) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'notice-action';
        button.textContent = notice.action.label;
        button.addEventListener('click', notice.action.run);
        row.append(button);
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
        action: { label: t('extension.signIn.openWeb'), run: this.signIn },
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
    // Says what the other participants can actually hear.
    if (state.capturing && state.outbound !== 'off') notices.push(outboundNotice(state));
    return notices;
  }
}
