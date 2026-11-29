/**
 * The update page: installs a new release over the folder Chrome runs this
 * extension from, then restarts it. Opened from the popup and the settings page
 * (`openUpdatePage`), one tab at a time.
 */
import { mountPage } from '../../src/pages/mount-page';
import { UpdatePage } from './update-page';

// Never reloaded for a language change: a reload in the middle of an install would
// drop the folder grant and the run with it, and the page closes on its own when
// the install restarts the extension.
mountPage(() => <UpdatePage />, { followLocale: false });
