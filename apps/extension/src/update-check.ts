/**
 * Whether a newer release of this extension is out, for the popup to say so.
 *
 * The extension ships as a load-unpacked zip on GitHub Releases. Chrome on Windows
 * and macOS refuses a self-hosted CRX, so there is no `update_url` and nothing
 * updates on its own: this notice IS the update path. The web app answers
 * `GET /extension/latest.json` with the newest release (200) or `{"version":null}`
 * (404) when there is none, and sends `Access-Control-Allow-Origin: *`, so no
 * host permission is needed to read it.
 *
 * The answer is cached in `chrome.storage.local`. A popup opens many times an
 * hour and a release is rare, so asking every time would only add a request to
 * every open. How long depends on what the answer said. One naming a newer
 * release is kept a day: the notice is already showing, and asking again changes
 * nothing until the person installs it. One saying "nothing newer" is kept an
 * hour only, because a release published just after it was cached would
 * otherwise go unseen for up to a day — the very case this notice exists for.
 *
 * Nothing here throws. Offline, a 5xx, a body that is not the expected shape, a
 * version that does not parse, or storage failing: each is "no notice", because a
 * popup that broke over an update check would be worse than one that missed it.
 */

/** What the popup needs to offer an update. */
export interface AvailableUpdate {
  version: string;
  downloadUrl: string;
  /**
   * The release's notes, as plain or markdown text, for the update page's
   * "what's new". Optional on the wire: a web build older than the field sends
   * none, and a value that is not a non-empty string is read as none.
   */
  notes?: string;
}

/**
 * The most of the notes kept, the same cap the web applies. Repeated here because
 * the answer crosses a network: a web build that forgot it must not hand a popup a
 * megabyte to cache and an update page a wall to render.
 */
export const RELEASE_NOTES_MAX_CHARS = 2000;

/** Notes as the page may show them, or undefined when the field is absent or unusable. */
export function readReleaseNotes(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (text === '') return undefined;
  const points = [...text];
  return points.length <= RELEASE_NOTES_MAX_CHARS
    ? text
    : `${points.slice(0, RELEASE_NOTES_MAX_CHARS - 1).join('')}…`;
}

/** The cached answer: the newest release, or null when the web app had none. */
interface CachedCheck {
  checkedAt: number;
  latest: AvailableUpdate | null;
}

export const UPDATE_CHECK_KEY = 'chatofy.updateCheck';
/** How long an answer naming a release newer than the installed one is kept. */
export const UPDATE_CHECK_TTL_MS = 24 * 60 * 60 * 1000;
/** How long an answer with nothing newer than the installed version is kept. */
export const UPDATE_CHECK_NOTHING_NEWER_TTL_MS = 60 * 60 * 1000;
/** A popup lives seconds; a check that has not answered by then never will in time. */
const FETCH_TIMEOUT_MS = 5000;

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/**
 * `a` against `b`: negative when older, 0 when equal, positive when newer, and
 * null when either is not a plain `MAJOR.MINOR.PATCH`.
 *
 * Plain only, on purpose. Chrome's manifest version is dotted integers and cannot
 * carry a prerelease tag, so a `0.3.0-beta` release is one this extension could
 * never report having installed — offering it would nag forever.
 */
export function compareVersions(a: string, b: string): number | null {
  const left = VERSION.exec(a);
  const right = VERSION.exec(b);
  if (!left || !right) return null;
  for (let part = 1; part <= 3; part += 1) {
    const diff = Number(left[part]) - Number(right[part]);
    if (diff !== 0) return Math.sign(diff);
  }
  return 0;
}

/** Whether `latest` is strictly newer than `installed`; false when either does not parse. */
export function isNewerVersion(latest: string, installed: string): boolean {
  const order = compareVersions(latest, installed);
  return order !== null && order > 0;
}

/** An http(s) URL, or null. The value is opened in a tab, so nothing else may pass. */
function httpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * The release a `latest.json` body names, null for a valid "no release" answer,
 * and undefined for a body that is neither — which is not cached, so the next
 * popup asks again instead of trusting it for a day.
 */
function parseLatest(body: unknown): AvailableUpdate | null | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const { version, downloadUrl, notes } = body as Record<string, unknown>;
  if (version === null) return null;
  if (typeof version !== 'string') return undefined;
  const url = httpUrl(downloadUrl);
  if (url === null) return undefined;
  // Notes never decide validity: a release without usable notes is still a release.
  const text = readReleaseNotes(notes);
  return text === undefined
    ? { version, downloadUrl: url }
    : { version, downloadUrl: url, notes: text };
}

/**
 * The cached answer while it is still fresh for `installedVersion`.
 *
 * Freshness is judged against the version installed NOW, not the one installed
 * when the answer was cached: an answer naming 0.3.0 is "newer" to 0.2.0 and
 * kept a day, but once 0.3.0 is installed the same answer says nothing newer
 * and is kept only an hour, so the release after it is found within the hour.
 */
async function readCache(now: number, installedVersion: string): Promise<CachedCheck | undefined> {
  try {
    const stored = await chrome.storage.local.get(UPDATE_CHECK_KEY);
    const value = stored[UPDATE_CHECK_KEY] as Partial<CachedCheck> | undefined;
    if (typeof value?.checkedAt !== 'number') return undefined;
    const latest = value.latest === null ? null : parseLatest(value.latest);
    if (latest === undefined) return undefined;
    const newer = latest !== null && isNewerVersion(latest.version, installedVersion);
    const ttl = newer ? UPDATE_CHECK_TTL_MS : UPDATE_CHECK_NOTHING_NEWER_TTL_MS;
    // A clock moved backwards reads as stale, not as fresh forever.
    const age = now - value.checkedAt;
    if (age < 0 || age >= ttl) return undefined;
    return { checkedAt: value.checkedAt, latest };
  } catch {
    return undefined;
  }
}

async function fetchLatest(webBaseUrl: string): Promise<AvailableUpdate | null | undefined> {
  try {
    const res = await fetch(`${webBaseUrl}/extension/latest.json`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    // 404 is the route's "no release yet", and it says so in its body; anything
    // else that is not ok is a failure, not an answer.
    if (!res.ok && res.status !== 404) return undefined;
    return parseLatest(await res.json());
  } catch {
    return undefined;
  }
}

/**
 * The release to offer, or null when there is nothing newer than `installedVersion`
 * or the question could not be answered.
 *
 * Only a real answer is cached — a release, or the route saying there is none. A
 * failure is not, so a popup opened offline does not suppress the notice at all.
 * The comparison runs after the cache, so the notice goes away as soon as the new
 * version is installed, without waiting for the cache to expire.
 */
export async function checkForUpdate({
  webBaseUrl,
  installedVersion,
  now = Date.now(),
}: {
  webBaseUrl: string;
  installedVersion: string;
  now?: number;
}): Promise<AvailableUpdate | null> {
  let latest = (await readCache(now, installedVersion))?.latest;
  if (latest === undefined) {
    latest = await fetchLatest(webBaseUrl);
    if (latest === undefined) return null;
    try {
      await chrome.storage.local.set({
        [UPDATE_CHECK_KEY]: { checkedAt: now, latest } satisfies CachedCheck,
      });
    } catch {
      // Uncached is only a repeat request next time.
    }
  }
  return latest !== null && isNewerVersion(latest.version, installedVersion) ? latest : null;
}
