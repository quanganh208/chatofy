/**
 * The welcome page: first-run setup. Opened by the worker on install, and by the
 * popup at whichever step is still open (`welcome.html#signIn`).
 */
import { mountPage } from '../../src/pages/mount-page';
import { WelcomePage } from './welcome-page';

mountPage(() => <WelcomePage />);
