/**
 * The popup's entry point.
 *
 * The recording notice that used to be static markup here lives on the welcome
 * page now; the popup shows no Start until setup says it was read
 * (`popup-view.ts`).
 */
import { createRoot } from 'react-dom/client';
import { followLocale, loadLocale } from '../../src/stored-locale';
import { intlLocale } from '../../src/i18n';
import { Popup } from './popup';

import './style.css';

// The account's language before the first render, so the popup never paints
// English and then flips; a change while it is open (its own verify reading one
// made on web) reloads it, which for a popup is a blink.
const host = document.getElementById('app');
if (host) {
  void loadLocale().then(() => {
    // Before the first render, so a screen reader announces the popup in the
    // language its words are in.
    document.documentElement.lang = intlLocale;
    followLocale(() => location.reload());
    createRoot(host).render(<Popup />);
  });
}
