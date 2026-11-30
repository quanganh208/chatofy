import {
  AUTO_DETECT,
  LANGUAGE_CODES,
  allLanguagePairs,
  canAutoDetectInto,
  representablePair,
  sessionLanguagePairSchema,
  type SessionLanguagePair,
} from '@chatofy/types';
import type { OverlayState } from '../../src/messages';
import { locale, t } from '../../src/i18n';
import { DEFAULT_CAPTURE_PAIR } from '../../src/settings';
import { offersSignIn } from '../../src/overlay-sign-in';
import { compactDirectionsOf, speakerSummaryOf } from '../../src/speaker-languages';
import { OverlayMenu, type MenuOption } from './overlay-menu';
import { createOverlaySwitch, toWorker } from './overlay-popover';
import { OverlayQuickSettings } from './overlay-quick-settings';

/**
 * A pair as a menu value, which has to be a string.
 *
 * Private to this overlay and never sent anywhere: the message to the worker
 * carries the decoded pair, so this encoding is not a second wire format.
 */
function encodePairOption(pair: SessionLanguagePair): string {
  return `${pair.source}:${pair.target}`;
}

/**
 * The inverse of {@link encodePairOption}, checked against the registry and
 * made representable, as every pick is on the other surfaces: a detect pair
 * for a target this build cannot detect into is never stored from here.
 */
export function decodePairOption(value: string): SessionLanguagePair | null {
  const [source, target] = value.split(':');
  const parsed = sessionLanguagePairSchema.safeParse({ source, target });
  return parsed.success ? representablePair(parsed.data) : null;
}

/**
 * How long a pick outranks the renders that still carry the pair before it: the
 * worker writes the room's memory, and a running capture reopens, before either
 * comes back. Long enough for a reopen, short enough that a pick the worker
 * refused does not stay on screen as if it had been taken.
 */
const PENDING_PICK_MS = 4000;

/**
 * Every pair, listed by who speaks what as the popup asks it, and grouped by
 * what the reader speaks: the default's language first, because it is the one
 * a fresh capture most often runs, then the registry's order. In each group the
 * other side's declared languages, then "auto-detect" where the shipped
 * identification can detect into the reader's language (`canAutoDetectInto`,
 * the rule every surface offers it by).
 *
 * The closed face is the two directions the pair translates, which depend on
 * whether the reader's own leg is on — so the options are rebuilt when it flips.
 */
function pairOptions(outboundOn: boolean): MenuOption<string>[] {
  const declared = allLanguagePairs(LANGUAGE_CODES);
  const mine = [
    DEFAULT_CAPTURE_PAIR.target,
    ...LANGUAGE_CODES.filter((code) => code !== DEFAULT_CAPTURE_PAIR.target),
  ];
  const pairs = mine.flatMap((target): SessionLanguagePair[] => [
    ...declared.filter((pair) => pair.target === target),
    ...(canAutoDetectInto(target) ? [{ source: AUTO_DETECT, target } as const] : []),
  ]);
  return pairs.map((pair) => ({
    value: encodePairOption(pair),
    label: speakerSummaryOf(pair, t, locale),
    short: compactDirectionsOf(pair, outboundOn, t),
  }));
}

/**
 * The panel's language controls and footer: the two directions (a menu of who
 * speaks what), quick settings, Start/Stop, and the switch that translates the
 * reader's own speech into the call.
 *
 * The settings live here as well as in the popup, and that is not duplication for
 * its own sake: a call in its own window has no toolbar, so the popup can only be
 * opened from some other tab in some other window. Without these, the only thing
 * reachable mid-call would be start and stop.
 *
 * The pair here is the CALL's, not the account's. A pick is sent as `callPair`:
 * the worker remembers it for this room and reopens a running capture on it, and
 * the account's pair stays the default for rooms with no memory. While capturing,
 * the panel shows the pair the capture actually runs on; otherwise the room's
 * remembered pair, then the account's — the pair Start would use.
 *
 * Every change is sent to the worker rather than written here: `callPair` for the
 * pair, `settings` for the outbound switch, `voice` for the quick settings panel
 * (`overlay-quick-settings.ts`), `toggle` and `signIn` for the button. The worker
 * owns the stores, and is the only context that can reopen a running capture.
 */
export class OverlayControls {
  readonly element: HTMLDivElement;
  /** The directions row, placed under the title bar by the overlay. */
  readonly directions: HTMLButtonElement;
  private readonly pair: OverlayMenu<string>;
  private readonly quick: OverlayQuickSettings;
  private readonly outbound: HTMLButtonElement;
  private readonly toggle: HTMLButtonElement;
  private readonly hint: HTMLSpanElement;
  private state: OverlayState = { capturing: false, lines: [], outbound: 'off', errors: {} };
  /** The pair remembered for this page's room, followed from storage. */
  private roomPair: SessionLanguagePair | undefined;
  /** Whether the options' faces were last built for the reader's leg on. */
  private facesFor: boolean | undefined;
  /** A pick not yet reflected in what the worker or storage says. */
  private pending: { value: string; until: number } | undefined;

  constructor(layer: HTMLElement, host: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'controls';

    this.pair = new OverlayMenu({
      label: t('extension.languagePair.label'),
      id: 'pair',
      layer,
      host,
      options: pairOptions(false),
      onChoose: (value) => this.choosePair(value),
    });
    this.facesFor = false;
    this.directions = this.pair.button;
    this.directions.classList.add('directions');

    this.quick = new OverlayQuickSettings(layer, host, this.element);

    // Translating the user's own speech is a separate choice from translating the
    // meeting, because it opens their microphone and speaks for them. A switch,
    // because it is a mode that stays on, not an action. Flipped mid-call, the
    // worker reopens the capture with the leg on or off, so it applies at once.
    this.outbound = createOverlaySwitch(t('extension.settings.outbound'));
    this.outbound.addEventListener('click', () => {
      const on = !this.outboundOn;
      this.setOutbound(on);
      void toWorker({ type: 'settings', outbound: on });
    });

    // This starts and stops CAPTURE, and it is a control of its own rather than a
    // button on the indicator: the indicator is not dismissible and must not look
    // like it is.
    this.toggle = document.createElement('button');
    this.toggle.className = 'toggle';
    this.toggle.type = 'button';
    this.toggle.addEventListener('click', () => {
      // Nothing is updated locally. A click in the page cannot itself grant the
      // permission capture needs, so the honest answer — started, or the reason it
      // could not be — comes back from the worker as a render.
      void toWorker({ type: offersSignIn(this.state) ? 'signIn' : 'toggle' });
    });

    this.hint = document.createElement('span');
    this.hint.className = 'hint';

    this.element.append(this.quick.button, this.toggle, this.outbound, this.hint);
  }

  closeMenus(): void {
    this.pair.close();
    this.quick.close();
  }

  destroy(): void {
    this.pair.destroy();
    this.quick.destroy();
  }

  /** The room's remembered pair changed, or was read for the first time. */
  setRoomPair(pair: SessionLanguagePair | undefined): void {
    this.roomPair = pair;
    this.render(this.state);
  }

  /**
   * The pair the panel shows: the running capture's own, or — idle — the one
   * Start would use, which is the room's when it remembers one.
   */
  shownPair(): SessionLanguagePair | undefined {
    const stored = this.state.settings?.languagePair;
    if (this.state.capturing) return stored;
    return this.roomPair ?? stored;
  }

  render(state: OverlayState): void {
    this.state = state;
    // Whatever the worker says is stored, wherever it was last changed from — this
    // overlay or the popup.
    if (state.settings) this.setOutbound(state.settings.outbound);
    this.paintPair();

    // Signed out, the way in is the sign-in notice in the strip, and everything
    // here is for a capture that cannot start yet. Never while capturing: Stop
    // must not be taken away from a meeting that is still being recorded
    // (`offersSignIn` already says so).
    this.quick.render(state.settings);
    const signIn = offersSignIn(state);
    this.element.hidden = signIn;
    // Not before there is a pair to show: a guessed default would be a claim.
    this.directions.hidden = signIn || this.shownPair() === undefined;
    if (signIn) this.closeMenus();

    this.toggle.textContent = state.capturing
      ? t('extension.capture.stop')
      : t('extension.capture.start');
    this.toggle.classList.toggle('stop', state.capturing);

    // The first start in a window like this one cannot come from the button: Chrome
    // only grants capture to an extension the user invoked through Chrome's own UI.
    // So the hint names the ways that work, using the shortcut actually assigned —
    // there may be none, and printing the suggested one anyway would be a lie.
    this.hint.hidden = state.capturing;
    this.hint.textContent = state.shortcut
      ? t('extension.overlay.firstTimeShortcut', { shortcut: state.shortcut })
      : t('extension.overlay.firstTimeMenu');
  }

  private get outboundOn(): boolean {
    return this.outbound.getAttribute('aria-checked') === 'true';
  }

  private setOutbound(on: boolean): void {
    this.outbound.setAttribute('aria-checked', String(on));
    this.paintPair();
  }

  /** The directions face for the shown pair, rebuilt when the reader's leg flips. */
  private paintPair(): void {
    const on = this.outboundOn;
    if (this.facesFor !== on) {
      this.facesFor = on;
      this.pair.setOptions(pairOptions(on));
    }
    const shown = this.shownPair();
    const value = shown ? encodePairOption(shown) : undefined;
    if (this.pending && (this.pending.value === value || Date.now() > this.pending.until)) {
      this.pending = undefined;
    }
    const painted = this.pending?.value ?? value;
    if (painted) this.pair.setValue(painted);
  }

  private choosePair(value: string): void {
    const languagePair = decodePairOption(value);
    // Unreachable while every option was built by `encodePairOption`; a value
    // that does not decode is not a pair to send.
    if (!languagePair) return;
    this.pending = { value, until: Date.now() + PENDING_PICK_MS };
    void toWorker({ type: 'callPair', languagePair });
  }
}
