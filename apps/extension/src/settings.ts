import {
  DEFAULT_MIC_PROCESSING,
  languagePairOf,
  representablePair,
  type LanguagePair,
  type MicProcessing,
  type SessionLanguagePair,
} from '@chatofy/types';
import type { CaptureSettings } from './messages';
import { readCachedPreferences } from './preferences-cache';
import { captureVoicesOf, syncedFieldsOf } from './preferences-mapping';
import { DEV_API_BASE_URL } from './api-host-permission';
import { locale } from './i18n';
import { firstRunPair } from './speaker-languages';
import { DEV_WEB_BASE_URL } from './web-origin';

/**
 * What this machine remembers about its meetings, and the one-off consent flag.
 *
 * Only what is about THIS machine lives here: whether its own microphone is in
 * play, how that microphone is processed, and whether timings are reported.
 * Which way the person reads a call, which voice speaks and which AI Context a
 * meeting runs under belong to the account and are read from its cached
 * preferences (`preferences-cache.ts`), so `loadSettings` hands a capture one
 * object assembled from both without either store holding the other's fields.
 */

const KEY = 'chatofy.settings';
const NOTICE_KEY = 'chatofy.recordingNoticeSeen';

/**
 * Where the API lives, decided at build time and not by the user.
 *
 * There used to be a field in the popup for this, which made it the one setting
 * a person could edit into something unreachable. It is gone, so the value has
 * to arrive with the bundle. Missing here means a development build: `wxt zip`
 * refuses to package without it, so nothing carrying this placeholder can be
 * released.
 */
/**
 * The development fallback, exported so `.env.example` can be checked against
 * it instead of restating it by hand. The template shows this value as a
 * commented line, which only tells the truth while the two agree.
 */
export const DEFAULT_API_BASE_URL = DEV_API_BASE_URL;

// `||`, not `??`: a blank `WXT_API_BASE_URL=` is unset, as it is for the manifest's
// host permission (`apiHostPermission`), so the two never name different hosts.
const API_BASE_URL: string =
  (import.meta.env.WXT_API_BASE_URL as string | undefined) || DEFAULT_API_BASE_URL;

/** The web app's development address, checked against `.env.example` the same way. */
export const DEFAULT_WEB_BASE_URL = DEV_WEB_BASE_URL;

/**
 * Where the web app lives, decided at build time like the API: the popup asks it
 * whether a newer release exists, sends people there to download one, and hands
 * sign-in to it. No host permission covers it — the release route answers CORS
 * for any origin — but the manifest's `externally_connectable` names its origin
 * (`web-origin.ts`), and the worker accepts a sign-in only from that origin, so
 * both are derived from this one variable. A trailing slash
 * is dropped so paths can be appended without doubling it.
 */
export const WEB_BASE_URL: string = (
  (import.meta.env.WXT_WEB_BASE_URL as string | undefined) || DEFAULT_WEB_BASE_URL
).replace(/\/+$/, '');

/**
 * English into Vietnamese: the other side speaking English, read by the user in
 * Vietnamese. What the in-call menu lists first; a fresh capture opens on
 * {@link firstRunPair} instead, which follows the interface language.
 */
export const DEFAULT_CAPTURE_PAIR: LanguagePair = languagePairOf('en', 'vi');

/** What a capture needs from this machine's own store. */
type LocalSettings = Pick<CaptureSettings, 'reportMetrics' | 'outbound' | 'micProcessing'>;

const LOCAL_KEYS = ['reportMetrics', 'outbound', 'micProcessing'] as const;

const DEFAULT_LOCAL: LocalSettings = {
  reportMetrics: false,
  // Off. This leg opens the user's microphone and translates what they say
  // into the meeting; it is not something to discover after the fact.
  outbound: false,
  micProcessing: DEFAULT_MIC_PROCESSING,
};

/**
 * The stored mic processing switches, each one validated on its own.
 *
 * Field by field rather than all or nothing: a profile that saved one switch
 * keeps it even when another is missing or malformed, and a value that is not
 * an object at all reads as the defaults.
 */
function storedMicProcessing(value: Record<string, unknown> | undefined): MicProcessing {
  const candidate = value?.micProcessing;
  const raw = (typeof candidate === 'object' && candidate !== null ? candidate : {}) as Record<
    string,
    unknown
  >;
  const pick = (k: keyof MicProcessing): boolean => {
    const stored = raw[k];
    return typeof stored === 'boolean' ? stored : DEFAULT_MIC_PROCESSING[k];
  };
  return {
    echoCancellation: pick('echoCancellation'),
    noiseSuppression: pick('noiseSuppression'),
    autoGainControl: pick('autoGainControl'),
  };
}

/**
 * The settings a capture opens with.
 *
 * `callPair` is the pair one call runs on when it is not the account's — a
 * room's remembered pair, or one picked for this call. The voices are then the
 * stored voices of THAT pair's languages, as they would be had the account held
 * it; nothing is written. Absent, the account's pair (or the first-run guess).
 */
export async function loadSettings(callPair?: SessionLanguagePair): Promise<CaptureSettings> {
  const stored = await chrome.storage.local.get(KEY);
  const value = stored[KEY] as Record<string, unknown> | undefined;
  const cached = await readCachedPreferences();
  // Signed out (or never synced) there is no account document, so a capture
  // opens on the first-run guess: the user speaks the interface language. It is
  // the pair the server gives a new account in that language, so the first sync
  // does not change it. The pair and the voice are never read from the local
  // value: values an older build kept there are not imported. The voices resolve
  // over the same defaults a stored document's absent entry reads as, so signing
  // in to an account that never chose a voice changes nothing.
  const guess = firstRunPair(locale);
  const synced = cached
    ? syncedFieldsOf(cached)
    : { languagePair: guess, ...captureVoicesOf(null, guess), contextId: undefined };
  if (callPair) {
    const languagePair = representablePair(callPair);
    Object.assign(synced, { languagePair, ...captureVoicesOf(cached, languagePair) });
  }
  return {
    ...synced,
    reportMetrics:
      typeof value?.reportMetrics === 'boolean' ? value.reportMetrics : DEFAULT_LOCAL.reportMetrics,
    outbound: typeof value?.outbound === 'boolean' ? value.outbound : DEFAULT_LOCAL.outbound,
    micProcessing: storedMicProcessing(value),
    // Never restored from storage. The build decides this now, and a value saved
    // by an older version points at whatever host that machine was developing
    // against.
    apiBaseUrl: API_BASE_URL,
  };
}

/**
 * Only this machine's own fields are written, picked by name.
 *
 * Callers build their argument by spreading a full settings object, and
 * TypeScript does not excess-property-check a spread, so the pair, the voice, the
 * context and `apiBaseUrl` all arrive at runtime with nothing in the type system
 * objecting. This function is the only place that can promise storage does not
 * carry them: the first three are the account's, the last is the build's.
 */
export async function saveSettings(settings: LocalSettings): Promise<void> {
  const persisted = Object.fromEntries(LOCAL_KEYS.map((key) => [key, settings[key]]));
  await chrome.storage.local.set({ [KEY]: persisted });
}

/**
 * Drop what an older build kept here that the account owns now: the pair, the
 * voice, the context and the pre-pair `direction`. Run once the popup uses the
 * account store, so an old value cannot be mistaken for a current one. Not
 * imported anywhere — the account's document starts from its own defaults.
 */
export async function dropLegacySyncedSettings(): Promise<void> {
  const stored = await chrome.storage.local.get(KEY);
  const value = stored[KEY] as Record<string, unknown> | undefined;
  if (!value) return;
  const extra = Object.keys(value).filter((k) => !(LOCAL_KEYS as readonly string[]).includes(k));
  if (extra.length === 0) return;
  await chrome.storage.local.set({
    [KEY]: Object.fromEntries(LOCAL_KEYS.filter((k) => k in value).map((k) => [k, value[k]])),
  });
}

/**
 * Whether the recording notice has already been shown.
 *
 * Kept apart from the settings object because it is not a setting: it records that
 * something was said to the user once, and folding it into a value the user edits
 * invites it to be reset by an unrelated change.
 */
export async function recordingNoticeSeen(): Promise<boolean> {
  const stored = await chrome.storage.local.get(NOTICE_KEY);
  return stored[NOTICE_KEY] === true;
}

export async function markRecordingNoticeSeen(): Promise<void> {
  await chrome.storage.local.set({ [NOTICE_KEY]: true });
}

/**
 * Calls `listener` when the recording notice is acknowledged. Returns the
 * unsubscribe.
 */
export function watchRecordingNoticeSeen(listener: () => void): () => void {
  const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local' && changes[NOTICE_KEY]?.newValue === true) listener();
  };
  chrome.storage.onChanged.addListener(onChanged);
  return () => chrome.storage.onChanged.removeListener(onChanged);
}
