/**
 * The settings page: Chrome's options page for the extension, and where the popup
 * sends anyone who wants more than the language pair.
 */
import { t } from '../../src/i18n';
import { mountPage } from '../../src/pages/mount-page';
import { PageFrame } from '../../src/pages/page-frame';
import { SettingsPane } from '../../src/pages/settings-pane';

mountPage(() => (
  <PageFrame
    pageName={t('extension.page.settings')}
    aside={t('extension.page.version', { version: chrome.runtime.getManifest().version })}
    width="wide"
  >
    <SettingsPane />
  </PageFrame>
));
