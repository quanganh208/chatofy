import { htmlLang, type Locale, type Translate } from '@chatofy/i18n';
import type { ExtensionRelease } from './extension-release';

/**
 * What `/extension` and its twin `/extension.md` both list, kept in one place so the
 * two cannot drift: the steps, the permissions in the order `apps/extension/wxt.config.ts`
 * declares them, the troubleshooting topics, and the release line.
 *
 * `name` is the permission as the manifest declares it. The sites
 * print as hosts, the API host depends on the build so it prints nothing here, and
 * the microphone has no manifest name at all — no manifest permission grants it.
 */
export const EXTENSION_PERMISSIONS = [
  { name: 'tabCapture', topic: 'TabCapture' },
  { name: 'offscreen', topic: 'Offscreen' },
  { name: 'storage', topic: 'Storage' },
  { name: 'activeTab', topic: 'ActiveTab' },
  { name: 'contextMenus', topic: 'ContextMenus' },
  { name: 'scripting', topic: 'Scripting' },
  { name: 'meet.google.com · *.zoom.us/wc · *.facebook.com/groupcall', topic: 'Sites' },
  { name: null, topic: 'Server' },
  { name: null, topic: 'Microphone' },
] as const;

/**
 * The numbered sequences, as dictionary keys. The page and `/extension.md` both walk
 * these, so a step added here reaches both. The first use step also carries a link to
 * `/register`, which each surface draws its own way.
 */
export const EXTENSION_INSTALL_STEPS = [
  'web.extensionPage.installStepOne',
  'web.extensionPage.installStepTwo',
  'web.extensionPage.installStepThree',
] as const;

export const EXTENSION_USE_STEPS = [
  'web.extensionPage.useStepOne',
  'web.extensionPage.useStepTwo',
  'web.extensionPage.useStepThree',
  'web.extensionPage.useStepFour',
] as const;

/** Updating without the popup's button: the path for versions from before it. */
export const EXTENSION_MANUAL_UPDATE_STEPS = [
  'web.extensionPage.updateStepOne',
  'web.extensionPage.updateStepTwo',
] as const;

export const EXTENSION_TROUBLE = [
  'Shortcut',
  'Microphone',
  'Zoom',
  'Manifest',
  'DeveloperMode',
] as const;

/**
 * The extension's own labels (popup and settings page), which the page quotes so a step names the button exactly as
 * the reader will see it in the extension.
 */
export function popupLabels(t: Translate) {
  return {
    setting: t('extension.settings.outbound'),
    // The settings page's own button; the popup's reads `popupAllow`.
    action: t('extension.settings.allowMicrophone'),
    popupAllow: t('extension.popup.allowMicrophone'),
    settingsPage: t('extension.popup.settings'),
    translation: t('extension.options.translation'),
    sites: t('extension.options.sites'),
    about: t('extension.options.about'),
    restart: t('extension.update.reload'),
    start: t('extension.popup.start'),
  };
}

/**
 * "Version 0.2.0 · November 28, 2026 · 1.2 MB", in the reader's locale.
 *
 * The date is the UTC calendar day GitHub recorded, not the server's: where this
 * process happens to run is not a property of the release.
 */
export function releaseMetaLine(t: Translate, locale: Locale, release: ExtensionRelease): string {
  const lang = htmlLang(locale);
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(release.publishedAt),
  );
  const size = new Intl.NumberFormat(lang, {
    style: 'unit',
    unit: 'megabyte',
    maximumFractionDigits: 1,
  }).format(release.size / 1_000_000);
  return t('web.extensionPage.releaseMeta', { version: release.version, date, size });
}
