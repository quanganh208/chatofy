// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

/**
 * The overlay's language-pair options read "<source> into <target>". In
 * Vietnamese the option opens on the source name, which keeps its capital like
 * any label, while the target sits mid-sentence and is written in lower case.
 *
 * The extension picks its dictionary once, from the browser's languages, when
 * `src/i18n` loads, so the browser is set to Vietnamese before the overlay is
 * imported.
 */
describe('overlay language-pair options in Vietnamese', () => {
  it('capitalises the source name and lower-cases the target', async () => {
    vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn(() => Promise.resolve()) } });
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['vi-VN']);
    vi.resetModules();
    const { Overlay } = await import('../entrypoints/content/overlay');

    const spy = vi.spyOn(Element.prototype, 'attachShadow');
    new Overlay();
    const root = spy.mock.results[0]?.value as ShadowRoot;
    spy.mockRestore();

    // The label span, not the option: the option also holds the selected check.
    const options = [...root.querySelectorAll('[role="option"] span:last-child')].map(
      (o) => o.textContent,
    );
    expect(options).toContain('Tiếng Việt sang tiếng Anh');
    expect(options).toContain('Tiếng Anh sang tiếng Việt');
    vi.unstubAllGlobals();
  });
});

describe('overlay auto-detect pair options', () => {
  it('offers detect into each identifiable target, and round-trips it', async () => {
    vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn(() => Promise.resolve()) } });
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-US']);
    vi.resetModules();
    const { Overlay } = await import('../entrypoints/content/overlay');
    const { decodePairOption } = await import('../entrypoints/content/overlay-controls');

    const spy = vi.spyOn(Element.prototype, 'attachShadow');
    const overlay = new Overlay();
    const root = spy.mock.results[0]?.value as ShadowRoot;
    spy.mockRestore();
    const options = [...root.querySelectorAll('#pair-list [role="option"] span:last-child')].map(
      (o) => o.textContent,
    );
    expect(options).toContain('Auto-detect into Vietnamese');
    expect(options).toContain('Auto-detect into English');
    // Chinese cannot be told apart by the shipped identification.
    expect(options.filter((o) => o?.startsWith('Auto-detect'))).toHaveLength(2);

    // A stored detect pair shows as one, by its short face and full name.
    overlay.render({
      capturing: false,
      lines: [],
      outbound: 'off',
      errors: {},
      settings: {
        languagePair: { source: 'detect', target: 'en' },
        voice: { speak: true, gender: 'female', speed: 1, volume: 1 },
        outbound: false,
      },
    });
    const pair = root.querySelector<HTMLButtonElement>('.controls .menu-button')!;
    expect(pair.textContent).toContain('Auto-detect → EN');
    expect(pair.getAttribute('aria-label')).toBe('Translate: Auto-detect into English');

    expect(decodePairOption('detect:vi')).toEqual({ source: 'detect', target: 'vi' });
    // Never stored from here: a detect pair this build cannot detect into.
    expect(decodePairOption('detect:zh')).toEqual({ source: 'vi', target: 'zh' });
    expect(decodePairOption('xx:vi')).toBeNull();
    vi.unstubAllGlobals();
  });
});
