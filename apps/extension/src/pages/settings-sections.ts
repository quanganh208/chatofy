/**
 * The settings page's sections, in nav order, and how a URL hash names one.
 *
 * Apart from the page itself so the service worker can check a section the
 * overlay asks to open (`openSettings`) without pulling React and the page's
 * components into the worker bundle.
 */

export const SETTINGS_SECTIONS = [
  'translation',
  'audio',
  'display',
  'sites',
  'account',
  // Above Appearance: what lives on the web is reached for more often than the theme.
  'web',
  'appearance',
  'about',
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export function isSettingsSection(name: unknown): name is SettingsSection {
  return typeof name === 'string' && (SETTINGS_SECTIONS as readonly string[]).includes(name);
}

/** The section a hash names, or the first one for a hash that names none. */
export function sectionFromHash(hash: string): SettingsSection {
  const name = hash.replace(/^#/, '');
  return isSettingsSection(name) ? name : 'translation';
}
