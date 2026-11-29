/**
 * The update page: installs a new release over the folder Chrome runs this
 * extension from, then restarts it. Opened from the popup and the settings page
 * (`openUpdatePage`), one tab at a time.
 */
import { mountPage } from '../../src/pages/mount-page';
import { UpdatePage } from './update-page';

mountPage(() => <UpdatePage />);
