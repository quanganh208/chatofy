// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { destroyTrackedOverlays, trackOverlay } from './overlay-test-support';

/**
 * The overlay's language menu lists each pair by who speaks what, as the popup
 * asks it — "You speak Vietnamese, they speak English" — and its closed face is
 * the two directions the pair translates. In Vietnamese the language names sit
 * mid-sentence and are written in lower case.
 *
 * The extension picks its dictionary once, from the browser's languages, when
 * `src/i18n` loads, so the browser is set before the overlay is imported.
 */
afterEach(() => {
  destroyTrackedOverlays();
  document.body.replaceChildren();
});

async function mountIn(languages: string[]) {
  vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn(() => Promise.resolve()) } });
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
  vi.resetModules();
  const { Overlay } = await import('../entrypoints/content/overlay');
  const controls = await import('../entrypoints/content/overlay-controls');
  const spy = vi.spyOn(Element.prototype, 'attachShadow');
  const overlay = trackOverlay(new Overlay());
  const root = spy.mock.results[0]?.value as ShadowRoot;
  spy.mockRestore();
  // The label span, not the option: the option also holds the selected check.
  const options = () =>
    [...root.querySelectorAll('#pair-list [role="option"] span:last-child')].map(
      (o) => o.textContent,
    );
  return { overlay, root, options, decodePairOption: controls.decodePairOption };
}

describe('overlay language options in Vietnamese', () => {
  it('names both speakers, with the language names in lower case', async () => {
    const { options } = await mountIn(['vi-VN']);
    expect(options()).toContain('Bạn nói tiếng Việt, người kia nói tiếng Anh');
    expect(options()).toContain('Bạn nói tiếng Anh, người kia nói tiếng Việt');
    vi.unstubAllGlobals();
  });
});

describe('overlay auto-detect options', () => {
  it('offers detect for each identifiable language, and round-trips it', async () => {
    const { overlay, root, options, decodePairOption } = await mountIn(['en-US']);
    expect(options()).toContain('You speak Vietnamese, they speak Vietnamese or English');
    expect(options()).toContain('You speak English, they speak Vietnamese or English');
    // Chinese cannot be told apart by the shipped identification.
    expect(options().filter((o) => o?.endsWith('Vietnamese or English'))).toHaveLength(2);

    // A stored detect pair shows as one, by its directions and its full name.
    overlay.render({
      capturing: false,
      lines: [],
      outbound: 'off',
      errors: {},
      settings: {
        languagePair: { source: 'detect', target: 'en' },
        voice: { speak: true, gender: 'female', speed: 1, volume: 1 },
        outbound: true,
      },
    });
    const pair = root.querySelector<HTMLButtonElement>('.menu-button.directions')!;
    expect(pair.textContent).toContain('Them: VI or EN → EN · You: EN → VI');
    expect(pair.getAttribute('aria-label')).toBe(
      'Languages: You speak English, they speak Vietnamese or English',
    );

    expect(decodePairOption('detect:vi')).toEqual({ source: 'detect', target: 'vi' });
    // Never stored from here: a detect pair this build cannot detect into.
    expect(decodePairOption('detect:zh')).toEqual({ source: 'vi', target: 'zh' });
    expect(decodePairOption('xx:vi')).toBeNull();
    vi.unstubAllGlobals();
  });
});
