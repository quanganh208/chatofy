import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { localizeDocument } from '../i18n';
import { applyTheme, loadTheme } from '../theme';
import './page.css';

/**
 * Starts an extension tab page: its language, its ground, then its tree.
 *
 * `localizeDocument` first and synchronously, so the `<title data-i18n>` each page
 * keeps in its static markup is in the reader's language before the tab strip
 * shows it. The theme is the account's cached choice, read before the first
 * render so the ground does not change under the reader once they are looking at
 * it — the same order the popup paints in. A failed read leaves the machine's own
 * scheme, which is what `system` means.
 */
export function mountPage(render: () => ReactNode): void {
  localizeDocument();
  const host = document.getElementById('app');
  if (!host) throw new Error('[chatofy] page markup has no #app');
  void loadTheme()
    .then(applyTheme)
    .catch((error: unknown) => console.warn('[chatofy] could not read the theme', error))
    .finally(() => createRoot(host).render(render()));
}
