import type { OverlayState } from '../../src/messages';
import { intlLocale, t } from '../../src/i18n';
import {
  DEFAULT_OVERLAY_DISPLAY,
  TEXT_SIZES,
  followOverlayDisplay,
  loadOverlayDisplay,
  type OverlayDisplay,
} from '../../src/overlay-display';
import { formatElapsed } from '../../src/overlay-elapsed';
import { followRoomPair, type RoomPairFollower } from '../../src/room-language-memory';
import { visibleOverlayPart } from '../../src/site-enablement';
import { OverlayControls } from './overlay-controls';
import { lotusMark } from './overlay-lotus-mark';
import { OverlayNotices } from './overlay-notices';
import { PanelFrame, chromeFrameStorage } from './overlay-panel-frame';
import { OverlayPill } from './overlay-pill';
import { toWorker } from './overlay-popover';
import { OVERLAY_STYLE, panelBackground } from './overlay-styles';
import { OverlayTranscript } from './overlay-transcript';

/** How often the panel looks at the page's URL for a room change no event announced. */
const ROOM_URL_POLL_MS = 1000;

/**
 * The in-meeting control centre: a floating panel the reader can drag, resize
 * and collapse to a pill, carrying the transcript, the capture controls and the
 * indicator that says the meeting is being recorded.
 *
 * The pieces are in their own modules — the frame (`overlay-panel-frame.ts`), the
 * transcript, the notice strip, the footer controls and their menus, the pill —
 * and this file assembles them. Four decisions here are about safety rather than
 * looks, and they live here so they are reviewed in one place.
 *
 * `attachShadow({ mode: 'closed' })`. An open shadow root is readable through
 * `element.shadowRoot` by any script on the page, and what is inside is a live
 * transcript of a private meeting. Closed means the page cannot reach it at all.
 *
 * Text nodes, never `innerHTML`, in every module. Every line of the transcript is
 * model output derived from what someone said out loud. Assigning it as HTML
 * would let a sentence containing markup become markup, on a page belonging to
 * someone else.
 *
 * **The capture indicator cannot be dismissed.** Everyone in the meeting is being
 * recorded and only the person running the extension knows; an indicator with a
 * close button is not an indicator. It sits in the title bar, which never scrolls
 * and never yields height, so the panel's own frame cannot push it out of view.
 * There are three ways to make less of this overlay — collapsing it, switching
 * Chatofy off globally, switching it off for a platform — and none is a route to
 * hiding it. Collapsing while capture runs gives the red pill, which pulses.
 * Switching a platform off does not hide a running capture either: the worker
 * stops it, and `index.ts` keeps this mounted until the render saying so arrives.
 * Dragging cannot hide it: every frame is clamped inside the viewport.
 *
 * Both halves of that rule live in `src/site-enablement.ts` as pure functions —
 * `visibleOverlayPart` and `mayUnmountOverlay` — which is where their tests are.
 *
 * The page's own listeners do not see what happens in here. Pointer, mouse and
 * key events stop at the shadow root's top element, so a meeting site's document
 * handlers — its own drag code, its keyboard shortcuts — cannot hijack a drag of
 * this panel or act on a key typed into its menus.
 *
 * The host carries no id. That is not what protects it — the page can still
 * select it with `body > div`, and the harness does exactly that. It is dropped
 * because a fixed, extension-specific id is a way for a meeting site to detect
 * that a user is running this.
 *
 * Attached to `document.body` with no dependency on any of Meet's own selectors,
 * so a layout change upstream cannot break it.
 */

/** Events that stop at the overlay rather than reaching the meeting page. */
const CONTAINED_EVENTS = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'mousedown',
  'mouseup',
  'click',
  'dblclick',
  'contextmenu',
  'keydown',
  'keyup',
  'wheel',
] as const;

export class Overlay {
  private readonly root: ShadowRoot;
  private readonly container: HTMLDivElement;
  private readonly host: HTMLDivElement;
  private readonly pill: OverlayPill;
  private readonly panel: HTMLDivElement;
  private readonly header: HTMLDivElement;
  private readonly indicator: HTMLSpanElement;
  private readonly indicatorLabel: HTMLSpanElement;
  private readonly notices: OverlayNotices;
  private readonly transcript: OverlayTranscript;
  private readonly list: HTMLUListElement;
  private readonly controls: OverlayControls;
  private readonly frame: PanelFrame;
  private ticker: ReturnType<typeof setInterval> | undefined;
  private readonly stopFollowingDisplay: () => void;
  private readonly room: RoomPairFollower;
  private readonly stopFollowingNavigation: () => void;

  /**
   * Collapsed until asked otherwise.
   *
   * Per page load rather than stored. A meeting is the unit someone decides this
   * for, and persisting it would carry one call's choice into the next one — the
   * panel reappearing over a call it was never opened on. Where the panel sits IS
   * stored, per site: that is a fact about the reader's screen, not about a call.
   */
  private expanded = false;
  private state: OverlayState = { capturing: false, lines: [], outbound: 'off', errors: {} };

  constructor() {
    // No id: not for protection, which is the `:host` reset's job, but so a
    // meeting site cannot detect a Chatofy user by looking for one.
    const host = document.createElement('div');
    this.host = host;
    // Closed: the page must not be able to read a private meeting's transcript out
    // of our own DOM.
    this.root = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = OVERLAY_STYLE;

    this.container = document.createElement('div');
    this.container.className = 'root';
    // The overlay speaks the extension's language, not the page's: without its own
    // `lang` a screen reader voices Vietnamese lines with the page's voice and CJK
    // text takes the page's glyph choice. Set here rather than on the host, which
    // sits in the page's DOM where an attribute is something the site can query.
    this.container.lang = intlLocale;
    for (const type of CONTAINED_EVENTS) {
      this.container.addEventListener(type, (event) => event.stopPropagation());
    }

    this.pill = new OverlayPill(() => this.setExpanded(true));

    this.panel = document.createElement('div');
    this.panel.className = 'panel';

    // The title bar, which is also the drag handle.
    this.header = document.createElement('div');
    this.header.className = 'header';
    const grip = document.createElement('button');
    grip.type = 'button';
    grip.className = 'grip';
    grip.textContent = '⋮⋮';
    grip.setAttribute('aria-label', t('extension.overlay.move'));
    grip.title = t('extension.overlay.move');
    const brand = document.createElement('span');
    brand.className = 'brand';
    const brandMark = document.createElement('span');
    brandMark.className = 'brand-mark';
    brandMark.append(lotusMark(16, 'header-lotus'));
    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = 'Chatofy';
    brand.append(brandMark, title);

    // Hidden until a state says otherwise. This script runs on every meeting page,
    // and `render` only arrives once the worker answers — so a visible default
    // announced that the meeting was being recorded on pages where capture had
    // never started.
    this.indicator = document.createElement('span');
    this.indicator.className = 'indicator';
    this.indicator.hidden = true;
    // Not a live region: its timer changes every second, and a status role would
    // have a screen reader read the time out each time it did.
    this.indicator.title = t('extension.overlay.capturingIndicator');
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.setAttribute('aria-hidden', 'true');
    this.indicatorLabel = document.createElement('span');
    this.indicator.append(dot, this.indicatorLabel);

    const spacer = document.createElement('span');
    spacer.className = 'spacer';
    const collapse = document.createElement('button');
    collapse.className = 'collapse';
    collapse.type = 'button';
    collapse.textContent = '—';
    collapse.title = t('extension.overlay.collapse');
    collapse.setAttribute('aria-label', t('extension.overlay.collapseLabel'));
    collapse.addEventListener('click', () => this.setExpanded(false));
    this.header.append(grip, brand, this.indicator, spacer, collapse);

    this.notices = new OverlayNotices({
      signIn: () => void toWorker({ type: 'signIn' }),
      callPair: (languagePair) => void toWorker({ type: 'callPair', languagePair }),
      dismissMismatch: () => void toWorker({ type: 'languageMismatch.dismiss' }),
      allowMicrophone: () => void toWorker({ type: 'allowMicrophone' }),
    });
    this.transcript = new OverlayTranscript();
    this.list = this.transcript.element;
    this.controls = new OverlayControls(this.container, host);

    const resize = document.createElement('button');
    resize.type = 'button';
    resize.className = 'resize';
    resize.setAttribute('aria-label', t('extension.overlay.resize'));
    resize.title = t('extension.overlay.resize');

    // Title bar (with the indicator), the call's two directions, strip,
    // transcript, footer: the recording indicator sits above the thing someone is
    // reading, and cannot be scrolled away from. The directions sit right under
    // it, so the strip's language hint is read beside the line it would change.
    this.panel.append(
      this.header,
      this.controls.directions,
      this.notices.element,
      this.list,
      this.controls.element,
      resize,
    );
    this.container.append(this.pill.element, this.panel);
    this.root.append(style, this.container);
    document.body.append(host);

    this.frame = new PanelFrame({
      root: this.container,
      panel: this.panel,
      header: this.header,
      moveHandle: grip,
      resizeHandle: resize,
      host: window.location.host,
      storage: chromeFrameStorage(),
      onInteract: () => this.controls.closeMenus(),
    });

    // Today's look until the stored display arrives, then whatever the reader
    // chose, followed live: Settings in another tab, or another meeting tab's
    // size buttons, restyle this one without a reload — reloading a meeting tab
    // drops the grant capture needs.
    //
    // Skipped where the script has no storage — a page whose extension was
    // reloaded under it, as `chromeFrameStorage` notes — and a read that fails
    // leaves the defaults, which is the overlay as it always was.
    this.applyDisplay(DEFAULT_OVERLAY_DISPLAY);
    const storage = typeof chrome === 'undefined' ? undefined : chrome.storage;
    if (storage?.local && storage.onChanged) {
      this.stopFollowingDisplay = followOverlayDisplay((display) => this.applyDisplay(display));
      loadOverlayDisplay().then(
        (display) => this.applyDisplay(display),
        () => undefined,
      );
      // The pair this room's next capture would run on, which the panel shows
      // while nothing is captured here (`OverlayControls.shownPair`). The room
      // is the page's URL NOW, looked at again on every render, on opening the
      // panel and on every in-page navigation: Meet goes from its landing page
      // into a call without reloading, and this script was mounted on the first.
      this.room = followRoomPair(
        () => window.location.href,
        (pair) => this.controls.setRoomPair(pair),
      );
      const refresh = () => this.room.refresh();
      // Ahead of the menu opening, so the pick is offered over this room's pair.
      this.controls.directions.addEventListener('click', refresh, { capture: true });
      window.addEventListener('popstate', refresh);
      // Meet enters a call with `history.pushState`, which fires no `popstate`;
      // the Navigation API's `currententrychange` does. A one-second look at the
      // URL backs both up where that API is missing: `refresh` only compares a
      // string unless the room really changed.
      const navigation = (window as { navigation?: EventTarget }).navigation;
      navigation?.addEventListener('currententrychange', refresh);
      const poll = window.setInterval(refresh, ROOM_URL_POLL_MS);
      this.stopFollowingNavigation = () => {
        window.removeEventListener('popstate', refresh);
        navigation?.removeEventListener('currententrychange', refresh);
        window.clearInterval(poll);
      };
    } else {
      this.stopFollowingDisplay = () => undefined;
      this.room = { refresh: () => undefined, stop: () => undefined };
      this.stopFollowingNavigation = () => undefined;
    }

    this.render(this.state);
  }

  /**
   * The reader's display settings, onto the panel. The text size is a class
   * choosing a literal scale in the sheet, and the opacity an inline background
   * from a clamped number: nothing here becomes a custom property the page could
   * reach (see `overlay-styles.ts`).
   */
  private applyDisplay(display: OverlayDisplay): void {
    for (const size of TEXT_SIZES) {
      this.container.classList.toggle(`text-${size}`, size === display.textSize);
    }
    this.panel.style.background = panelBackground(display.backgroundOpacity);
    this.transcript.setDisplay(display);
    this.transcript.render(this.state);
  }

  /**
   * Take the whole overlay off the page.
   *
   * Called only when Chatofy is switched off for this platform, and only once
   * nothing is being captured — `mayUnmountOverlay` is the guard, and it lives
   * apart from this class so the rule can be tested without a DOM. Removing the
   * host is the difference between "off" meaning the panel is hidden and "off"
   * meaning the extension left no trace on the page.
   */
  destroy(): void {
    this.stopTicker();
    this.stopFollowingDisplay();
    this.room.stop();
    this.stopFollowingNavigation();
    this.frame.destroy();
    this.controls.destroy();
    this.host.remove();
  }

  /** Open the panel, as the worker's `expand` message asks. */
  expand(): void {
    this.setExpanded(true);
  }

  private setExpanded(expanded: boolean): void {
    this.expanded = expanded;
    // Opened is when the pair is read: it must be this page's room's.
    if (expanded) this.room.refresh();
    if (!expanded) this.controls.closeMenus();
    this.applyVisibility();
  }

  private applyVisibility(): void {
    const part = visibleOverlayPart({ capturing: this.state.capturing, expanded: this.expanded });
    const revealed = this.panel.hidden && part === 'panel';
    this.pill.hidden = part !== 'pill';
    this.panel.hidden = part !== 'panel';
    // A hidden list cannot scroll, so lines that arrived behind the pill left it
    // wherever it was. Re-pinned once it is on screen again.
    if (revealed) this.transcript.repin();
    this.paintElapsed();
  }

  render(state: OverlayState): void {
    // Capture starting is the one event that opens the panel by itself. The user
    // asked for this — through the popup, the shortcut or the context menu — and a
    // translation nobody can read is not the thing they asked for. Stopping does
    // not close it again: the transcript stays readable after the call.
    if (state.capturing && !this.state.capturing) this.expanded = true;
    // The other: the worker refusing a shortcut or menu start while signed out,
    // so the sign-in it is asking for is on screen rather than behind the pill.
    if (state.expand) this.expanded = true;
    this.state = state;
    // Before the controls paint, so a page that moved rooms since the last
    // render does not show the room it left (`followRoomPair`).
    this.room.refresh();

    this.indicator.hidden = !state.capturing;
    this.notices.render(state);
    this.controls.render(state);
    this.transcript.render(state);
    this.syncTicker();
    this.applyVisibility();
  }

  /** The elapsed time, when the worker knows when capture began. */
  private elapsed(): string | undefined {
    const startedAt = this.state.capturingSince;
    if (!this.state.capturing || startedAt === undefined) return undefined;
    return formatElapsed(Date.now() - startedAt);
  }

  /**
   * Write the indicator and the pill. Without a known start — a capture the
   * worker found running after a restart — they say "Capturing" with no timer
   * rather than a time that would be wrong.
   */
  private paintElapsed(): void {
    const elapsed = this.elapsed();
    this.indicatorLabel.textContent =
      elapsed === undefined
        ? t('extension.overlay.capturing')
        : t('extension.overlay.capturingFor', { elapsed });
    this.pill.update(this.state.capturing, elapsed);
  }

  /** A one-second tick while there is a timer to show, and none otherwise. */
  private syncTicker(): void {
    const wanted = this.state.capturing && this.state.capturingSince !== undefined;
    if (wanted && this.ticker === undefined) {
      this.ticker = setInterval(() => this.paintElapsed(), 1000);
    } else if (!wanted) {
      this.stopTicker();
    }
  }

  private stopTicker(): void {
    if (this.ticker === undefined) return;
    clearInterval(this.ticker);
    this.ticker = undefined;
  }
}
