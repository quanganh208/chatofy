import {
  ttsVoiceCatalogSchema,
  type LanguageCode,
  type TtsVoiceCatalog,
  type VoiceGender,
} from '@chatofy/types';
import type { CaptureVoice, CaptureVoicePatch, OverlayState } from '../../src/messages';
import { intlLocale, t } from '../../src/i18n';
import {
  DEFAULT_OVERLAY_DISPLAY,
  loadOverlayDisplay,
  saveOverlayDisplay,
  stepTextSize,
  type OverlayTextSize,
} from '../../src/overlay-display';
import { voiceMenuOptions, voiceMenuValue, voicePatchOf } from '../../src/overlay-voice-options';
import { DEFAULT_CAPTURE_VOICE, withVoicePatch } from '../../src/preferences-mapping';
import { nearestPreset, SPEED_PRESETS } from '../../src/voice-speed-presets';
import { OverlayMenu } from './overlay-menu';
import { OverlayPopover, createOverlaySwitch, overlayButton, toWorker } from './overlay-popover';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** How long a change of the reader's outranks the worker's renders. */
const PENDING_MS = 1500;

/**
 * Three slider tracks with their knobs, drawn node by node: the overlay never
 * parses a string into markup. Decorative; the button's label names it.
 */
function slidersIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [name, value] of Object.entries({
    viewBox: '0 0 24 24',
    width: '16',
    height: '16',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'aria-hidden': 'true',
    focusable: 'false',
  })) {
    svg.setAttribute(name, value);
  }
  const segments: Array<[number, number, number, number]> = [
    [21, 4, 14, 4],
    [10, 4, 3, 4],
    [21, 12, 12, 12],
    [8, 12, 3, 12],
    [21, 20, 16, 20],
    [12, 20, 3, 20],
    [14, 2, 14, 6],
    [8, 10, 8, 14],
    [16, 18, 16, 22],
  ];
  for (const [x1, y1, x2, y2] of segments) {
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', String(x1));
    line.setAttribute('y1', String(y1));
    line.setAttribute('x2', String(x2));
    line.setAttribute('y2', String(y2));
    svg.append(line);
  }
  return svg;
}

/** A labelled row of the panel: the name, then its control. */
function row(label: string, ...controls: HTMLElement[]): HTMLDivElement {
  const element = document.createElement('div');
  element.className = 'quick-row';
  const name = document.createElement('span');
  name.className = 'quick-label';
  name.textContent = label;
  element.append(name, ...controls);
  return element;
}

/**
 * The footer's quick settings panel: how the meeting's translation is read (aloud or not,
 * which voice, how fast, how loud) and how big the transcript is, without
 * leaving the call. A call in its own window has no toolbar, so this is the
 * only place these are reachable mid-call; "All settings" opens the rest.
 *
 * Every voice change goes to the worker as `voice`, which applies it to a
 * running capture in place — volume at once, the rest from the next turn —
 * and never reopens it. The text size is the reader's display setting in
 * `chrome.storage.local`, which the overlay already follows. Nothing here
 * reads the account: the worker sends what it holds in every render.
 *
 * No sample button, unlike Settings: a sample played from here would play into
 * the meeting tab, which is being captured.
 */
export class OverlayQuickSettings {
  private readonly popover: OverlayPopover;
  private readonly speak: HTMLButtonElement;
  private readonly voiceMenu: OverlayMenu<string>;
  private readonly speedMenu: OverlayMenu<string>;
  private readonly volume: HTMLInputElement;
  private readonly volumeText: HTMLSpanElement;
  private readonly smaller: HTMLButtonElement;
  private readonly larger: HTMLButtonElement;
  private readonly rows: Record<'voice' | 'speed' | 'volume', HTMLDivElement>;
  private readonly percent = new Intl.NumberFormat(intlLocale, { style: 'percent' });
  private readonly defaultLabel = (gender: VoiceGender): string =>
    t('extension.settings.voiceDefaultGender', {
      gender: t(
        gender === 'female' ? 'extension.settings.voiceFemale' : 'extension.settings.voiceMale',
      ),
    });
  private readonly catalogs = new Map<LanguageCode, TtsVoiceCatalog>();
  private readonly asking = new Set<LanguageCode>();
  /** The catalog the voice list was last built from, so a render does not rebuild it. */
  private listed: TtsVoiceCatalog | null | undefined;
  private language: LanguageCode | null = null;
  private voice: CaptureVoice = DEFAULT_CAPTURE_VOICE;
  private textSize: OverlayTextSize = DEFAULT_OVERLAY_DISPLAY.textSize;
  /** Between a drag's first `input` and its `change`, so a render does not yank the thumb. */
  private dragging = false;
  /**
   * The reader's latest change and when it was made. Renders keep arriving
   * several times a second with the transcript, and one published before the
   * worker recorded the change would flip the switch back for a frame; so for a
   * moment the change is laid over what the worker sends.
   */
  private pending: { patch: CaptureVoicePatch; at: number } | null = null;

  constructor(layer: HTMLElement, host: HTMLElement, frame?: HTMLElement) {
    this.popover = new OverlayPopover({
      label: t('extension.overlay.quickSettings'),
      // Sliders rather than "⋯": a bare ellipsis beside the pair picker did not
      // say that voice, speed, volume and text size are behind it.
      face: slidersIcon(),
      frame,
      id: 'quick-panel',
      layer,
      host,
      owns: (path) => this.voiceMenu.owns(path) || this.speedMenu.owns(path),
      onOpen: () => {
        this.askCatalog();
        this.readTextSize();
      },
      onClose: () => {
        this.voiceMenu.close();
        this.speedMenu.close();
        // A drag cut short by the panel closing never sends its `change`; left
        // set, the thumb would stop following the worker for good.
        this.dragging = false;
      },
    });

    this.speak = createOverlaySwitch(t('extension.overlay.speak'));
    this.speak.addEventListener('click', () => this.change({ speak: !this.voice.speak }));

    this.voiceMenu = new OverlayMenu<string>({
      label: t('extension.overlay.voice'),
      id: 'quick-voice',
      layer,
      host,
      options: voiceMenuOptions(null, this.defaultLabel),
      onChoose: (value) => {
        const patch = voicePatchOf(value, this.catalog());
        if (patch) this.change(patch);
      },
    });

    const number = new Intl.NumberFormat(intlLocale);
    this.speedMenu = new OverlayMenu<string>({
      label: t('extension.overlay.speed'),
      id: 'quick-speed',
      layer,
      host,
      options: SPEED_PRESETS.map((preset) => ({
        value: String(preset),
        label: t('extension.settings.speedValue', { speed: number.format(preset) }),
      })),
      onChoose: (value) => this.change({ speed: Number(value) }),
    });

    // 0–100 rather than 0–1, so each arrow press is one whole percent. Live
    // while it moves, kept once on release: one account write per drag.
    this.volume = document.createElement('input');
    this.volume.type = 'range';
    this.volume.className = 'quick-range';
    this.volume.min = '0';
    this.volume.max = '100';
    this.volume.step = '1';
    this.volume.setAttribute('aria-label', t('extension.overlay.volume'));
    this.volume.addEventListener('input', () => {
      this.dragging = true;
      this.change({ volume: this.volumeValue() }, false);
    });
    this.volume.addEventListener('change', () => {
      this.dragging = false;
      this.change({ volume: this.volumeValue() });
    });
    this.volumeText = document.createElement('span');
    this.volumeText.className = 'quick-readout';

    this.smaller = overlayButton('quick-step', 'A−', t('extension.overlay.textSmaller'));
    this.larger = overlayButton('quick-step', 'A+', t('extension.overlay.textLarger'));
    this.smaller.addEventListener('click', () => this.stepText(-1));
    this.larger.addEventListener('click', () => this.stepText(1));
    const steps = document.createElement('span');
    steps.className = 'quick-steps';
    steps.append(this.smaller, this.larger);

    const allSettings = overlayButton('quick-link', t('extension.overlay.allSettings'));
    allSettings.addEventListener('click', () => {
      // A content script cannot open an extension page; the worker can.
      void toWorker({ type: 'openSettings', section: 'audio' });
      this.popover.close(true);
    });

    const title = document.createElement('span');
    title.className = 'quick-title';
    title.setAttribute('aria-hidden', 'true');
    title.textContent = t('extension.overlay.quickSettings');
    this.rows = {
      voice: row(t('extension.overlay.voice'), this.voiceMenu.button),
      speed: row(t('extension.overlay.speed'), this.speedMenu.button),
      volume: row(t('extension.overlay.volume'), this.volume, this.volumeText),
    };
    this.popover.panel.append(
      title,
      this.speak,
      this.rows.voice,
      this.rows.speed,
      this.rows.volume,
      row(t('extension.overlay.textSize'), steps),
      allSettings,
    );

    // Until the worker says what is stored, there is nothing honest to show.
    this.button.disabled = true;
    this.paint();
  }

  get button(): HTMLButtonElement {
    return this.popover.button;
  }

  /** What the worker holds for the meeting's translation. */
  render(settings: OverlayState['settings']): void {
    this.button.disabled = !settings;
    if (!settings) {
      this.close();
      return;
    }
    if (settings.languagePair.target !== this.language) this.pending = null;
    this.language = settings.languagePair.target;
    const pending = this.pending;
    if (pending && Date.now() - pending.at > PENDING_MS) this.pending = null;
    this.voice = this.pending ? withVoicePatch(settings.voice, this.pending.patch) : settings.voice;
    // A pair changed while the panel is open asks for the new target's voices.
    if (this.popover.isOpen) this.askCatalog();
    this.paint();
  }

  close(refocus = false): void {
    this.voiceMenu.close();
    this.speedMenu.close();
    this.popover.close(refocus);
  }

  destroy(): void {
    this.close();
    this.voiceMenu.destroy();
    this.speedMenu.destroy();
    this.popover.destroy();
  }

  private catalog(): TtsVoiceCatalog | null {
    return this.language ? (this.catalogs.get(this.language) ?? null) : null;
  }

  /**
   * Once per language, asked of the worker, which holds the token this page
   * must not. A failure is not kept, so the next open asks again; until then
   * the two defaults are the whole list, and both are real choices.
   */
  private askCatalog(): void {
    const language = this.language;
    if (!language || this.catalogs.has(language) || this.asking.has(language)) return;
    this.asking.add(language);
    void toWorker({ type: 'voices', language }).then((answer) => {
      this.asking.delete(language);
      const parsed = ttsVoiceCatalogSchema.safeParse(answer);
      if (!parsed.success) return;
      this.catalogs.set(language, parsed.data);
      this.paint();
    });
  }

  /** Shown at once, then sent; the worker's next render confirms it. */
  private change(patch: CaptureVoicePatch, persist = true): void {
    if (!this.language) return;
    this.voice = withVoicePatch(this.voice, patch);
    const earlier = this.pending && Date.now() - this.pending.at <= PENDING_MS;
    this.pending = {
      patch: earlier && this.pending ? { ...this.pending.patch, ...patch } : patch,
      at: Date.now(),
    };
    this.paint();
    // The language named, so a pair changed elsewhere meanwhile cannot move
    // this choice onto another language's voice.
    void toWorker({ type: 'voice', patch, persist, language: this.language });
  }

  /**
   * The stored size, read each time the panel opens rather than followed: the
   * overlay already follows the key, and the buttons only need to step from
   * what is stored when they are on screen. Skipped where the script has no
   * storage, as the overlay skips it.
   */
  private readTextSize(): void {
    const storage = typeof chrome === 'undefined' ? undefined : chrome.storage;
    if (!storage?.local) return;
    loadOverlayDisplay().then(
      (display) => {
        this.textSize = display.textSize;
        this.paint();
      },
      () => undefined,
    );
  }

  private volumeValue(): number {
    return Math.min(1, Math.max(0, Number(this.volume.value) / 100));
  }

  private stepText(delta: 1 | -1): void {
    const next = stepTextSize(this.textSize, delta);
    if (next === this.textSize) return;
    this.textSize = next;
    this.paint();
    void saveOverlayDisplay({ textSize: next }).catch(() => undefined);
  }

  private paint(): void {
    const catalog = this.catalog();
    const speaks = this.voice.speak;
    this.speak.setAttribute('aria-checked', String(speaks));
    // As in Settings: with read-aloud off, how it would be read is not a choice.
    this.rows.voice.hidden = !speaks;
    this.rows.volume.hidden = !speaks;
    // Hidden only on an explicit "no": an API that does not say keeps the control.
    this.rows.speed.hidden = !speaks || catalog?.speedAdjustable === false;

    if (catalog !== this.listed) {
      this.listed = catalog;
      this.voiceMenu.setOptions(voiceMenuOptions(catalog, this.defaultLabel));
    }
    this.voiceMenu.setValue(voiceMenuValue(catalog, this.voice));
    this.speedMenu.setValue(String(nearestPreset(this.voice.speed)));
    if (!this.dragging) this.volume.value = String(Math.round(this.voice.volume * 100));
    this.volumeText.textContent = this.percent.format(this.voice.volume);

    this.smaller.disabled = stepTextSize(this.textSize, -1) === this.textSize;
    this.larger.disabled = stepTextSize(this.textSize, 1) === this.textSize;
  }
}
