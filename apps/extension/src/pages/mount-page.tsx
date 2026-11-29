import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { followLocale, loadLocale } from '../account-locale';
import { localizeDocument } from '../i18n';
import { applyTheme, loadTheme } from '../theme';
import './page.css';

/**
 * Starts an extension tab page: its language, its ground, then its tree.
 *
 * The language is the account's cached choice, read before anything is filled in,
 * so the `<title data-i18n>` each page keeps in its static markup and the first
 * render are already in it — nothing paints English and then flips. The theme is
 * read the same way, so the ground does not change under the reader once they are
 * looking at it. A failed read of either leaves the browser's own answer: its
 * language, and its scheme, which is what `system` means.
 *
 * A language changed while the page is open — the picker in Settings, or a verify
 * that read a change made on web — reloads it rather than re-rendering, because
 * text already formatted into state would stay in the old language. Every control
 * on these pages saves on change, so a reload loses nothing typed. `followLocale:
 * false` is for a page that must not reload under the reader at all.
 */
export function mountPage(
  render: () => ReactNode,
  { followLocale: follows = true }: { followLocale?: boolean } = {},
): void {
  const host = document.getElementById('app');
  if (!host) throw new Error('[chatofy] page markup has no #app');
  void (async () => {
    await loadLocale();
    localizeDocument();
    if (follows) followLocale(() => location.reload());
    try {
      applyTheme(await loadTheme());
    } catch (error) {
      console.warn('[chatofy] could not read the theme', error);
    }
    createRoot(host).render(render());
  })();
}
