import { WEB_BASE_URL } from './settings';

/**
 * Where on the web app each thing the extension does not do itself lives.
 *
 * One table, so no component concatenates a URL and a renamed web route fails the
 * spec beside it instead of shipping a dead link. Settings on the web is a dialog
 * opened by `?settings=<tab>` on any app route (`apps/web/src/components/settings/
 * settings-tab-ids.ts`); `/translate/one-way` is the route used, and a signed-out visit
 * goes through web sign-in, which keeps the query. Not bare `/translate`: that address
 * only forwards to `/translate/one-way`, and a reader who arrives through it waits for
 * two page loads instead of one.
 */
const WEB_PATHS = {
  /** Create and edit AI Contexts: web has no per-context URL, so the tab. */
  aiContext: '/translate/one-way?settings=ai-context',
  glossary: '/glossary',
  history: '/history',
  team: '/translate/one-way?settings=team',
  billing: '/translate/one-way?settings=billing',
  pricing: '/pricing',
  profile: '/translate/one-way?settings=account',
  home: '/translate/one-way',
} as const;

export type WebLinkName = keyof typeof WEB_PATHS;

/** The full address of a web destination, from the build's web origin. */
export function webLinkUrl(name: WebLinkName): string {
  return `${WEB_BASE_URL}${WEB_PATHS[name]}`;
}

/** Opens a web destination in a new tab. Rejects when the browser refuses the tab. */
export async function openWebLink(name: WebLinkName): Promise<void> {
  await chrome.tabs.create({ url: webLinkUrl(name) });
}

/** For a click handler: a refused tab is logged, never an unhandled rejection. */
export function openWebLinkFromClick(name: WebLinkName): void {
  openWebLink(name).catch((error: unknown) =>
    console.warn(`[chatofy] could not open the web app (${name})`, error),
  );
}
