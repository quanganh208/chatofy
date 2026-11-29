import { describe, expect, it } from 'vitest';
import { isExtensionPageSender } from './extension-page-sender';

const ID = 'abcdefghijklmnopabcdefghijklmnop';
const page = (path: string) => `chrome-extension://${ID}/${path}`;
const OFFSCREEN = page('offscreen.html');

describe('isExtensionPageSender', () => {
  it('admits the page it names, whatever its query or hash', () => {
    expect(isExtensionPageSender({ id: ID, url: OFFSCREEN }, ID, OFFSCREEN)).toBe(true);
    expect(isExtensionPageSender({ id: ID, url: `${OFFSCREEN}?x=1#y` }, ID, OFFSCREEN)).toBe(true);
  });

  // The language-mismatch hint is the offscreen document's to send: every
  // other page of the extension shares its id and its lack of a tab.
  it.each([
    ['the popup', page('popup.html')],
    ['Settings', page('options.html')],
    ['Welcome', page('welcome.html')],
    ['the update page', page('update.html')],
  ])('refuses %s in the offscreen document’s place', (_name, url) => {
    expect(isExtensionPageSender({ id: ID, url }, ID, OFFSCREEN)).toBe(false);
  });

  it('refuses a content script, another extension, and a sender with no URL', () => {
    expect(isExtensionPageSender({ id: ID, url: OFFSCREEN, tab: { id: 3 } }, ID, OFFSCREEN)).toBe(
      false,
    );
    expect(
      isExtensionPageSender({ id: 'other', url: OFFSCREEN.replace(ID, 'other') }, ID, OFFSCREEN),
    ).toBe(false);
    expect(
      isExtensionPageSender(
        { id: ID, url: page('offscreen.html').replace(ID, 'x') },
        ID,
        OFFSCREEN,
      ),
    ).toBe(false);
    expect(isExtensionPageSender({ id: ID }, ID, OFFSCREEN)).toBe(false);
    expect(isExtensionPageSender({ id: ID, url: 'not a url' }, ID, OFFSCREEN)).toBe(false);
  });
});
