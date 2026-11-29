import {
  AUTO_DETECT,
  LANGUAGE_CODES,
  allLanguagePairs,
  canAutoDetectInto,
  representablePair,
  samePair,
  sessionLanguagePairSchema,
  type LanguageCode,
  type SessionLanguagePair,
} from '@chatofy/types';
import { languageNameForSentence } from '@chatofy/i18n';
import type { OverlayState } from '../../src/messages';
import { locale, t } from '../../src/i18n';
import { DEFAULT_CAPTURE_PAIR } from '../../src/settings';
import { offersSignIn } from '../../src/overlay-sign-in';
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

const shortName = (code: LanguageCode): string => t(`web.languageShort.${code}`);

/**
 * Every declared pair, the default first because it is the one a fresh capture
 * already runs, then "Auto-detect into …" for each target the shipped
 * identification can detect into (`canAutoDetectInto`, the rule every surface
 * offers it by).
 */
function pairOptions(): MenuOption<string>[] {
  const declared = [
    DEFAULT_CAPTURE_PAIR,
    ...allLanguagePairs(LANGUAGE_CODES).filter((pair) => !samePair(pair, DEFAULT_CAPTURE_PAIR)),
  ].map((pair) => ({
    value: encodePairOption(pair),
    // The option opens on the source name, so only the target sits mid-sentence.
    label: t('extension.overlay.pairOption', {
      source: t(`common.languageName.${pair.source}`),
      target: languageNameForSentence(t, locale, pair.target),
    }),
    // Short names ("EN", "Việt", "越"), the reader-facing ones web uses: the
    // face has to fit beside Stop on a 300 px panel, and a bare code is never
    // a language's name outside English. The full pair is the accessible name.
    short: `${shortName(pair.source)} → ${shortName(pair.target)}`,
  }));
  const detected = LANGUAGE_CODES.filter(canAutoDetectInto).map((target) => ({
    value: encodePairOption({ source: AUTO_DETECT, target }),
    label: t('extension.overlay.pairOptionDetect', {
      target: languageNameForSentence(t, locale, target),
    }),
    short: `${t('extension.overlay.detectShort')} → ${shortName(target)}`,
  }));
  return [...declared, ...detected];
}

/**
 * The footer: language pair, quick settings, "Also translate what I say", Start/Stop.
 *
 * The settings live here as well as in the popup, and that is not duplication for
 * its own sake: a call in its own window has no toolbar, so the popup can only be
 * opened from some other tab in some other window. Without these, the only thing
 * reachable mid-call would be start and stop.
 *
 * Every change is sent to the worker rather than written here: `settings` for
 * the pair and the outbound switch, `voice` for everything in the quick settings
 * panel (`overlay-quick-settings.ts`), `toggle` and `signIn` for the button. The
 * worker owns the store, and is the only context that can reopen a running
 * capture for a new pair or apply a voice to it in place.
 */
export class OverlayControls {
  readonly element: HTMLDivElement;
  private readonly pair: OverlayMenu<string>;
  private readonly quick: OverlayQuickSettings;
  private readonly outbound: HTMLButtonElement;
  private readonly toggle: HTMLButtonElement;
  private readonly hint: HTMLSpanElement;
  private state: OverlayState = { capturing: false, lines: [], outbound: 'off', errors: {} };

  constructor(layer: HTMLElement, host: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'controls';

    this.pair = new OverlayMenu({
      label: t('extension.overlay.languagePair'),
      id: 'pair',
      layer,
      host,
      options: pairOptions(),
      onChoose: () => this.sendSettings(),
    });

    this.quick = new OverlayQuickSettings(layer, host, this.element);

    // Translating the user's own speech is a separate choice from translating the
    // meeting, because it opens their microphone and speaks for them. A switch,
    // because it is a mode that stays on, not an action.
    this.outbound = createOverlaySwitch(t('extension.settings.outbound'));
    this.outbound.addEventListener('click', () => {
      this.setOutbound(!this.outboundOn);
      this.sendSettings();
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

    this.element.append(this.pair.button, this.quick.button, this.toggle, this.outbound, this.hint);
  }

  closeMenus(): void {
    this.pair.close();
    this.quick.close();
  }

  destroy(): void {
    this.pair.destroy();
    this.quick.destroy();
  }

  render(state: OverlayState): void {
    this.state = state;
    // Whatever the worker says is stored, wherever it was last changed from — this
    // overlay or the popup.
    if (state.settings) {
      this.pair.setValue(encodePairOption(state.settings.languagePair));
      this.setOutbound(state.settings.outbound);
    }

    // Signed out, the way in is the sign-in notice in the strip, and everything
    // here is for a capture that cannot start yet. Never while capturing: Stop
    // must not be taken away from a meeting that is still being recorded
    // (`offersSignIn` already says so).
    this.quick.render(state.settings);
    const signIn = offersSignIn(state);
    this.element.hidden = signIn;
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
  }

  private sendSettings(): void {
    const languagePair = decodePairOption(this.pair.value);
    // Unreachable while every option was built by `encodePairOption`; a value
    // that does not decode is not a pair to store.
    if (!languagePair) return;
    void toWorker({
      type: 'settings',
      languagePair,
      outbound: this.outboundOn,
    });
  }
}
