import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { color } from '@chatofy/ui';
import { describe, expect, it } from 'vitest';
import { OVERLAY_STYLE, panelBackground } from '../entrypoints/content/overlay-styles';
import { BACKGROUND_OPACITY_MIN, DEFAULT_OVERLAY_DISPLAY } from './overlay-display';

/**
 * The overlay's non-negotiables, as assertions rather than comments.
 *
 * Everything checked here was already written down and already true — and none of
 * it was tested, because `vitest.config.ts` includes only `src/**` and the overlay
 * lives under `entrypoints/`. Each of these fails silently by construction: a page
 * that can read the transcript, an overlay that has become invisible while still
 * passing a hit test, a themable hook a meeting site can grab. There is no symptom
 * to notice, which is the whole reason for pinning them from a directory the test
 * runner does look at.
 *
 * The style is imported rather than read as text. That is the same anchor
 * `token-parity.spec.ts` relies on: a value that was really evaluated cannot come
 * back empty because a regex stopped matching.
 */

const CONTENT_DIR = fileURLToPath(new URL('../entrypoints/content/', import.meta.url));
const read = (file: string) => readFileSync(`${CONTENT_DIR}${file}`, 'utf8');

const OVERLAY_SOURCE = read('overlay.ts');

/**
 * Every module the overlay is built from, not only the one that assembles it.
 * The panel is split across files, and a rule checked in one of them would pass
 * while the transcript, the menus or the notice strip broke it. Listed from the
 * directory, so a new module is covered the day it is added.
 */
const OVERLAY_MODULES = readdirSync(CONTENT_DIR).filter(
  (file) => /^overlay.*\.ts$/.test(file) && file !== 'overlay-styles.ts',
);

/**
 * Comments go first, everywhere below.
 *
 * Both files explain at length why they avoid the very things asserted here, so
 * the prose quotes every banned pattern. Matching against it would report a
 * violation that does not exist, and the natural way to "fix" that is to delete
 * the explanation — removing the note that keeps the next person from
 * reintroducing the real thing.
 */
const stripCss = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const stripTs = (ts: string) =>
  ts.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const STYLE = stripCss(OVERLAY_STYLE);
const SOURCE = stripTs(OVERLAY_SOURCE);
const ALL_SOURCES = OVERLAY_MODULES.map((file) => [file, stripTs(read(file))] as const);

describe('OVERLAY_STYLE', () => {
  /**
   * `all: initial !important` is blanket, so a second `:host` rule anywhere in
   * this sheet loses to it without warning — `:host { display: block }` added
   * while rearranging the panel would simply not apply.
   *
   * Asserted as exactly one rather than at least one on purpose: zero means the
   * regex stopped matching, and that must fail differently from two.
   */
  it('carries exactly one :host rule', () => {
    // Counted two ways, because the shapes fail differently. The rule form is what
    // the reset is written as; the bare occurrence count also sees the functional
    // form, and that is the one that gets past a reader. `:host(.something)` is
    // more specific than `:host`, so an important declaration inside it beats the
    // important reset — while a regex anchored on `:host {` matches neither it nor
    // the problem, and reports exactly one rule with a second one sitting above it.
    const hostRules = STYLE.match(/:host\s*\{[^}]*\}/g) ?? [];
    expect(hostRules).toHaveLength(1);
    expect(hostRules[0]).toContain('all: initial !important');
    expect(STYLE.match(/:host/g) ?? []).toHaveLength(1);
  });

  /**
   * A custom property on the host is a public styling interface. A meeting site
   * that finds one can restyle the overlay it is not supposed to reach into, so
   * every colour in this sheet is interpolated as a literal value instead.
   */
  it('resolves every token to a literal, never a custom property', () => {
    expect(STYLE).not.toContain('var(');
  });

  /**
   * The transcript is the only direct child of the panel that takes the leftover
   * height, and it must be allowed to shrink.
   *
   * Scoped to direct children on purpose: the header's title also carries flex: 1,
   * which is what pushes the collapse button to the right. A reading of "the only
   * element with flex: 1" would demand removing that and break the header.
   *
   * min-height is asserted beside it because the pair is the invariant. flex: 1
   * alone leaves the automatic minimum size at the content height, the column
   * overflows the panel cap, and the hidden overflow cuts the row carrying Stop.
   */
  it('lets the transcript take the leftover height and shrink', () => {
    // Every rule for the selector, not the first one. A later block redeclaring
    // flex or min-height wins in the browser and loses to a regex that stopped
    // reading at the first match.
    const lines = STYLE.match(/\.lines\s*\{[^}]*\}/g) ?? [];
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/flex:\s*1\s*;/);
    expect(lines[0]).toMatch(/min-height:\s*0\s*;/);
  });

  /** The row carrying Stop never yields height to the transcript above it. */
  it('pins the control row', () => {
    const controls = STYLE.match(/\.controls\s*\{[^}]*\}/g) ?? [];
    expect(controls).toHaveLength(1);
    expect(controls[0]).toMatch(/flex:\s*none\s*;/);
  });

  /**
   * One ground, permanently.
   *
   * The overlay stands on someone else's video, and a content script's
   * `prefers-color-scheme` answers for the operating system rather than for the page
   * it is standing on — so following the user's theme would put a light panel over a
   * dark call. Web, the popup and mobile choose; this does not, and the way that
   * fails is by someone reaching for the light palette here to be consistent.
   */
  it('never reaches for the light palette', () => {
    const source = stripTs(
      readFileSync(
        fileURLToPath(new URL('../entrypoints/content/overlay-styles.ts', import.meta.url)),
        'utf8',
      ),
    );
    expect(source).not.toContain('colorLight');
    expect(source).not.toContain('palettes');
    // It must still be reading the shared dark palette rather than literals of its
    // own, or it drifts off the product the next time the palette moves.
    expect(source).toContain("from '@chatofy/ui'");
    expect(source).toMatch(/\bcolor\./);
  });

  // A floor, not decoration: every assertion above is satisfied by an empty
  // string, and an import that silently resolved to nothing would pass them all.
  it('was actually read', () => {
    expect(STYLE.length).toBeGreaterThan(2000);
  });
});

describe('overlay.ts and its modules', () => {
  /**
   * Every transcript line is model output derived from a private meeting. Assigned
   * as text, it is text; assigned as markup, the meeting decides what it is.
   * Every module, and every way of parsing a string into markup.
   */
  it('never parses a string into markup', () => {
    for (const [file, source] of ALL_SOURCES) {
      expect(source, file).not.toContain('innerHTML');
      expect(source, file).not.toContain('outerHTML');
      expect(source, file).not.toContain('insertAdjacentHTML');
      expect(source, file).not.toContain('DOMParser');
      expect(source, file).not.toContain('createContextualFragment');
    }
  });

  /**
   * The shadow root stays closed so the page cannot read a private meeting's
   * transcript back out of our own DOM.
   */
  it('attaches a closed shadow root', () => {
    expect(SOURCE).toContain("attachShadow({ mode: 'closed' })");
    for (const [file, source] of ALL_SOURCES) {
      expect(source, file).not.toContain("mode: 'open'");
    }
  });

  /**
   * No id on the host — not as protection, which is the `:host` reset's job, but
   * so a meeting site cannot detect a Chatofy user by querying for one.
   */
  it('leaves the host element unidentifiable', () => {
    for (const [file, source] of ALL_SOURCES) {
      expect(source, file).not.toMatch(/host\.id\s*=/);
      expect(source, file).not.toMatch(/host\.setAttribute\(/);
      expect(source, file).not.toMatch(/host\.(className|classList|dataset)\b/);
    }
  });

  /**
   * The overlay's text is in the extension's language, which is rarely the page's.
   * `lang` goes on the top element inside the closed shadow root: on the host it
   * would be one more attribute the meeting site can query.
   */
  it('marks its own language inside the shadow root, not on the host', () => {
    expect(SOURCE).toMatch(/this\.container\.lang\s*=\s*intlLocale/);
    expect(SOURCE).not.toMatch(/host\.lang\s*=/);
  });

  /**
   * The recording indicator sits in the title bar, and the title bar is appended
   * before the transcript, so the fact that a meeting is being recorded sits above
   * the thing someone is reading and cannot be scrolled away from. The title bar
   * is pinned (`flex: none`) so a short or resized panel cannot squeeze it out.
   */
  it('places the recording indicator above the transcript', () => {
    const header = SOURCE.match(/this\.header\.append\(([^)]*)\)/)?.[1] ?? '';
    expect(header).toContain('this.indicator');
    const panel = SOURCE.match(/this\.panel\.append\(([^)]*)\)/)?.[1] ?? '';
    expect(panel).toContain('this.header');
    expect(panel.indexOf('this.header')).toBeLessThan(panel.indexOf('this.list'));
    const headerRule = STYLE.match(/\.header\s*\{[^}]*\}/g) ?? [];
    expect(headerRule).toHaveLength(1);
    expect(headerRule[0]).toMatch(/flex:\s*none\s*;/);
  });

  /**
   * Nothing on the indicator dismisses it. The chip is built from a dot and a
   * label and never takes a listener; the collapse control lives beside it.
   */
  it('gives the recording indicator no control of its own', () => {
    expect(SOURCE).not.toMatch(/this\.indicator\.addEventListener/);
    expect(SOURCE).toMatch(/this\.indicator\.append\(dot, this\.indicatorLabel\)/);
  });

  /**
   * The menus carry an accessible name from the product's vocabulary. The old
   * selects once carried `title` set to the message schema's field names.
   */
  it('names the settings in product vocabulary', () => {
    const controls = stripTs(read('overlay-controls.ts'));
    expect(controls).toContain("label: t('extension.overlay.languagePair')");
    const quick = stripTs(read('overlay-quick-settings.ts'));
    expect(quick).toContain("label: t('extension.overlay.voice')");
    expect(quick).toContain("label: t('extension.overlay.speed')");
    expect(quick).toContain("label: t('extension.overlay.quickSettings')");
    const menu = stripTs(read('overlay-menu.ts'));
    expect(menu).toContain("setAttribute('aria-label', config.label)");
    expect(menu).toMatch(/setAttribute\('aria-label', `\$\{this\.config\.label\}/);
    for (const [file, source] of ALL_SOURCES) {
      // A title is always a translated string, never a literal.
      expect(source, file).not.toMatch(/\.title\s*=\s*['"`]/);
    }
  });

  /**
   * No native select. Its popup is drawn by the browser in the operating system's
   * theme — a white list over a dark call — which is what the menus replace.
   */
  it('draws its own menus rather than native selects', () => {
    for (const [file, source] of ALL_SOURCES) {
      expect(source, file).not.toContain("createElement('select')");
    }
  });

  /**
   * The page's own listeners must not see the overlay's pointer and key events,
   * or a meeting site's drag code or shortcuts could break a drag of the panel or
   * act on keys typed into its menus.
   */
  it('keeps its pointer and key events from the page', () => {
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'keydown']) {
      expect(SOURCE).toContain(`'${type}'`);
    }
    expect(SOURCE).toMatch(
      /this\.container\.addEventListener\(type, \(event\) => event\.stopPropagation\(\)\)/,
    );
    expect(stripTs(read('overlay-panel-frame.ts'))).toContain('setPointerCapture');
  });

  // The same floor as above, for the same reason: these are all absence
  // assertions, and absence is what an unread file looks like.
  it('was actually read', () => {
    expect(OVERLAY_MODULES.length).toBeGreaterThanOrEqual(7);
    const all = ALL_SOURCES.map(([, source]) => source).join('\n');
    expect(all.split('document.createElement').length - 1).toBeGreaterThan(30);
  });
});

/** WCAG relative luminance of an sRGB triple, 0–255 per channel. */
function luminance([r, g, b]: readonly number[]): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r!) + 0.7152 * channel(g!) + 0.0722 * channel(b!);
}

const hexRgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

function contrast(a: readonly number[], b: readonly number[]): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

/** An `rgba()` ground composited over an opaque backdrop. */
function composite(rgba: string, backdrop: readonly number[]): number[] {
  const parts = /rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/.exec(rgba);
  if (!parts) throw new Error(`not an rgba ground: ${rgba}`);
  const alpha = Number(parts[4]);
  return [1, 2, 3].map((at, i) => Number(parts[at]) * alpha + backdrop[i]! * (1 - alpha));
}

describe('the panel opacity floor', () => {
  /**
   * The reader picks how opaque the panel is, and the panel sits on a video
   * frame nobody can predict. A token check reads the token, not what it
   * composites to, so it would pass a panel the transcript cannot be read on.
   * The worst frame is pure white; at the lowest opacity the store allows, every
   * ink the transcript draws must still clear 4.5:1 on it.
   */
  const WHITE = [255, 255, 255];

  it.each([
    ['muted: the source line, the side label, the time', color.textMuted],
    ['secondary: a provisional translation', color.textSecondary],
    ['body: the translation', color.text],
  ])('holds %s at 4.5:1 over white', (_name, ink) => {
    const ground = composite(panelBackground(BACKGROUND_OPACITY_MIN), WHITE);
    expect(contrast(hexRgb(ink), ground)).toBeGreaterThanOrEqual(4.5);
  });

  /** Not a floor set so high it is the default: the reader has room to go lighter. */
  it('leaves the reader a range below the default', () => {
    expect(BACKGROUND_OPACITY_MIN).toBeLessThan(DEFAULT_OVERLAY_DISPLAY.backgroundOpacity);
    // And the floor is the edge, not a margin: one step lower would fail.
    const below = composite(panelBackground(BACKGROUND_OPACITY_MIN - 0.02), WHITE);
    expect(contrast(hexRgb(color.textMuted), below)).toBeLessThan(4.5);
  });
});
