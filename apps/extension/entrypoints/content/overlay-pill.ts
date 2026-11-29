import { t } from '../../src/i18n';
import { lotusMark } from './overlay-lotus-mark';

/**
 * The collapsed overlay. A button rather than a styled div, so it is reachable
 * by keyboard on a page whose own tab order we do not control.
 *
 * It says which of the two states it is standing in for. Idle, it leads with the
 * lotus and the product name. Capturing, the mark gives way to the pulsing dot on
 * a red pill, with the elapsed time and "Open" — a neutral pill over a call that
 * is being recorded would be the dismissible indicator this overlay is not
 * allowed to have, and the recording dot is never traded for a logo.
 */
export class OverlayPill {
  readonly element: HTMLButtonElement;
  private readonly mark: HTMLSpanElement;
  private readonly dot: HTMLSpanElement;
  private readonly label: HTMLSpanElement;
  private readonly open: HTMLSpanElement;
  private readonly chevron: HTMLSpanElement;

  constructor(onOpen: () => void) {
    this.element = document.createElement('button');
    this.element.className = 'pill';
    this.element.type = 'button';
    this.mark = document.createElement('span');
    this.mark.className = 'pill-mark';
    this.mark.append(lotusMark(16, 'pill-lotus'));
    this.dot = document.createElement('span');
    this.dot.className = 'pill-dot';
    this.label = document.createElement('span');
    this.label.className = 'pill-time';
    this.open = document.createElement('span');
    this.open.className = 'pill-open';
    this.open.textContent = t('extension.overlay.pillOpen');
    this.chevron = document.createElement('span');
    this.chevron.className = 'chevron';
    this.chevron.setAttribute('aria-hidden', 'true');
    this.chevron.textContent = '▲';
    this.element.append(this.mark, this.dot, this.label, this.open, this.chevron);
    this.element.addEventListener('click', onOpen);
  }

  set hidden(hidden: boolean) {
    this.element.hidden = hidden;
  }

  /** `elapsed` is the formatted time, or undefined when the start is not known. */
  update(capturing: boolean, elapsed: string | undefined): void {
    this.element.classList.toggle('live', capturing);
    this.mark.hidden = capturing;
    this.dot.hidden = !capturing;
    this.open.hidden = !capturing;
    this.chevron.hidden = capturing;
    if (capturing) {
      this.label.textContent =
        elapsed === undefined
          ? t('extension.overlay.capturing')
          : t('extension.overlay.capturingFor', { elapsed });
    } else {
      this.label.textContent = 'Chatofy';
    }
    this.element.title = capturing
      ? t('extension.overlay.pillLive')
      : t('extension.overlay.pillIdle');
  }
}
