import type { OverlayState } from '../../src/messages';
import { intlLocale, t } from '../../src/i18n';
import { DEFAULT_OVERLAY_DISPLAY, type OverlayDisplay } from '../../src/overlay-display';
import { isNearBottom, isNearTop } from '../../src/overlay-scroll';

/**
 * The transcript: one turn per line, newest last.
 *
 * Text nodes, never `innerHTML`. Every line is model output derived from what
 * someone said out loud. Assigning it as HTML would let a sentence containing
 * markup become markup, on a page belonging to someone else.
 *
 * Every turn carries a side, as a label and as the colour of its rule: "You" for
 * what the reader said (the outbound leg), "Them" for the meeting — with the
 * language it was said in beside it once that is known ("Them · EN"). With both legs
 * running the list interleaves two conversations that are translations of each
 * other, and a side marked only on one of them still leaves the reader counting.
 *
 * The view follows the conversation only while the reader is at the newest end
 * (the bottom, or the top when the reader put the newest line there). Scrolled
 * away to reread a line, a new turn leaves them where they are; scrolled back,
 * following resumes.
 *
 * What a line carries follows the reader's display settings (`overlay-display.ts`):
 * the heard source and the side label can be left out, and the time put in.
 * Leaving out the label keeps the side's colour rule, so the two conversations
 * stay apart even unlabelled.
 */
export class OverlayTranscript {
  readonly element: HTMLUListElement;
  private follow = true;
  private display: OverlayDisplay = DEFAULT_OVERLAY_DISPLAY;
  /** Built on first use and per language, never at module load, so it speaks the current one. */
  private clock: { locale: string; format: Intl.DateTimeFormat } | undefined;

  constructor() {
    this.element = document.createElement('ul');
    this.element.className = 'lines';
    // Focusable, so a keyboard can scroll it. Not a live region: the list is
    // rebuilt on every render, and a live region would read the whole
    // conversation out again each time a provisional line grew by a word.
    this.element.tabIndex = 0;
    this.element.addEventListener('scroll', () => {
      const list = this.element;
      this.follow = this.newestTop()
        ? isNearTop(list.scrollTop)
        : isNearBottom(list.scrollTop, list.clientHeight, list.scrollHeight);
    });
  }

  /** Takes effect from the next render, which the overlay issues straight after. */
  setDisplay(display: OverlayDisplay): void {
    if (display.order !== this.display.order) this.follow = true;
    this.display = display;
  }

  private newestTop(): boolean {
    return this.display.order === 'newestTop';
  }

  /** Where following pins the list: its start when the newest line is first. */
  private newestEnd(): number {
    return this.newestTop() ? 0 : this.element.scrollHeight;
  }

  private time(at: number): HTMLTimeElement {
    const locale = intlLocale;
    if (this.clock?.locale !== locale) {
      this.clock = {
        locale,
        format: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }),
      };
    }
    const time = document.createElement('time');
    time.className = 'at';
    const date = new Date(at);
    time.dateTime = date.toISOString();
    time.textContent = this.clock.format.format(date);
    return time;
  }

  render(state: OverlayState): void {
    const list = this.element;
    // Rebuilding empties the list for a moment, which resets its scroll position.
    // Kept so a reader scrolled up is not thrown to the top by the next turn.
    const keptScroll = list.scrollTop;
    const previousHeight = list.scrollHeight;
    list.replaceChildren();

    if (state.lines.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = state.capturing
        ? t('extension.overlay.listening')
        : t('extension.overlay.notCapturing');
      list.append(empty);
      this.follow = true;
      return;
    }

    const display = this.display;
    const lines = display.order === 'newestTop' ? [...state.lines].reverse() : state.lines;
    for (const line of lines) {
      const item = document.createElement('li');
      item.className = line.final ? 'line' : 'line live';
      const mine = line.origin === 'me';
      if (mine) item.classList.add('mine');

      if (display.timestamps) {
        // `timed` lays the time and the label out on one row (`overlay-styles.ts`).
        item.classList.add('timed');
        item.append(this.time(line.at));
      }

      if (display.speakerLabels) {
        const who = document.createElement('span');
        who.className = 'who';
        const side = mine ? t('extension.overlay.you') : t('extension.overlay.them');
        // With the language it was said in when that is known: on a detected
        // pair the side alone does not say which language a turn was in, and
        // with both legs running both languages are on screen.
        who.textContent = line.language
          ? t('extension.overlay.speakerIn', {
              who: side,
              language: t(`web.languageShort.${line.language}`),
            })
          : side;
        item.append(who);
      }

      const target = document.createElement('span');
      target.className = 'target';
      // textContent, never innerHTML: this string is model output derived from
      // speech, on a page that is not ours.
      target.textContent = line.targetText || '…';

      item.append(target);

      // A turn said in the target already shows its words as the line above.
      if (!display.translationOnly && !line.inTarget) {
        const source = document.createElement('span');
        source.className = 'source';
        source.textContent = line.sourceText;
        item.append(source);
      }
      list.append(item);
    }

    if (this.follow) list.scrollTop = this.newestEnd();
    else if (this.newestTop()) {
      // New and growing lines land ABOVE what the reader is rereading, so the
      // same offset would show other text. Shifted by what was added instead.
      list.scrollTop = keptScroll + (list.scrollHeight - previousHeight);
    } else list.scrollTop = keptScroll;
  }

  /** Back to the newest line, unless the reader had scrolled away to reread. */
  repin(): void {
    if (this.follow) this.element.scrollTop = this.newestEnd();
  }
}
