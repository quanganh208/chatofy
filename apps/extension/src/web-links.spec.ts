import { afterEach, describe, expect, it, vi } from 'vitest';
import { WEB_BASE_URL } from './settings';
import { openWebLink, webLinkUrl, type WebLinkName } from './web-links';

/**
 * Pins every destination. The `?settings=` ids are web's URL contract
 * (`apps/web/src/components/settings/settings-tab-ids.ts`) and the paths are its
 * app routes, so a rename there has to be mirrored here on purpose.
 */
const EXPECTED: Record<WebLinkName, string> = {
  aiContext: '/translate/one-way?settings=ai-context',
  glossary: '/glossary',
  history: '/history',
  team: '/translate/one-way?settings=team',
  billing: '/translate/one-way?settings=billing',
  pricing: '/pricing',
  profile: '/translate/one-way?settings=account',
  home: '/translate/one-way',
};

afterEach(() => vi.unstubAllGlobals());

describe('web links', () => {
  it.each(Object.entries(EXPECTED))('%s is %s on the web origin', (name, path) => {
    expect(webLinkUrl(name as WebLinkName)).toBe(`${WEB_BASE_URL}${path}`);
  });

  it('opens a destination in a new tab', async () => {
    const create = vi.fn(() => Promise.resolve({}));
    vi.stubGlobal('chrome', { tabs: { create } });
    await openWebLink('glossary');
    expect(create).toHaveBeenCalledWith({ url: `${WEB_BASE_URL}/glossary` });
  });

  it('rejects when the browser refuses the tab', async () => {
    vi.stubGlobal('chrome', { tabs: { create: () => Promise.reject(new Error('no')) } });
    await expect(openWebLink('home')).rejects.toThrow('no');
  });
});
