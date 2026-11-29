import type { OverlayState } from '../../src/messages';
import { t } from '../../src/i18n';
import { isNearBottom } from '../../src/overlay-scroll';

/**
 * The transcript: one turn per line, newest last.
 *
 * Text nodes, never `innerHTML`. Every line is model output derived from what
 * someone said out loud. Assigning it as HTML would let a sentence containing
 * markup become markup, on a page belonging to someone else.
 *
 * Every turn carries a side, as a label and as the colour of its rule: "You" for
 * what the reader said (the outbound leg), "Them" for the meeting. With both legs
 * running the list interleaves two conversations that are translations of each
 * other, and a side marked only on one of them still leaves the reader counting.
 *
 * The view follows the conversation only while the reader is at the bottom.
 * Scrolled up to reread a line, a new turn leaves them where they are; scrolled
 * back down, following resumes.
 */
export class OverlayTranscript {
  readonly element: HTMLUListElement;
  private follow = true;

  constructor() {
    this.element = document.createElement('ul');
    this.element.className = 'lines';
    // Focusable, so a keyboard can scroll it. Not a live region: the list is
    // rebuilt on every render, and a live region would read the whole
    // conversation out again each time a provisional line grew by a word.
    this.element.tabIndex = 0;
    this.element.addEventListener('scroll', () => {
      const list = this.element;
      this.follow = isNearBottom(list.scrollTop, list.clientHeight, list.scrollHeight);
    });
  }

  render(state: OverlayState): void {
    const list = this.element;
    // Rebuilding empties the list for a moment, which resets its scroll position.
    // Kept so a reader scrolled up is not thrown to the top by the next turn.
    const keptScroll = list.scrollTop;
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

    for (const line of state.lines) {
      const item = document.createElement('li');
      item.className = line.final ? 'line' : 'line live';
      const mine = line.origin === 'me';
      if (mine) item.classList.add('mine');

      const who = document.createElement('span');
      who.className = 'who';
      who.textContent = mine ? t('extension.overlay.you') : t('extension.overlay.them');

      const target = document.createElement('span');
      target.className = 'target';
      // textContent, never innerHTML: this string is model output derived from
      // speech, on a page that is not ours.
      target.textContent = line.targetText || '…';

      const source = document.createElement('span');
      source.className = 'source';
      source.textContent = line.sourceText;

      item.append(who, target, source);
      list.append(item);
    }

    list.scrollTop = this.follow ? list.scrollHeight : keptScroll;
  }

  /** Back to the newest line, unless the reader had scrolled up to reread. */
  repin(): void {
    if (this.follow) this.element.scrollTop = this.element.scrollHeight;
  }
}
