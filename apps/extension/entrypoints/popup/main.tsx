/**
 * The popup's entry point.
 *
 * The recording notice that used to be static markup here lives on the welcome
 * page now; the popup shows no Start until setup says it was read
 * (`popup-view.ts`).
 */
import { createRoot } from 'react-dom/client';
import { Popup } from './popup';

import './style.css';

const host = document.getElementById('app');
if (host) createRoot(host).render(<Popup />);
