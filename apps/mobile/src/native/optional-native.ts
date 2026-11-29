/**
 * Native modules the app can do without, loaded so a development build made before
 * they were added still starts.
 *
 * `expo-haptics` and `expo-localization` look their native half up when the module is
 * first evaluated and throw when it is missing. A phone running an older development
 * client would then fail at launch, before a single screen, for a selection tick and a
 * language hint. Required inside a `try` instead, each falls back to doing nothing:
 * no tick, and the account's or the remembered language decides the interface.
 *
 * Only for modules whose absence costs a nicety. The camera and the photo picker are
 * loaded where they are used, through `optionalNative`, and say so when missing.
 *
 * The native half is looked up BEFORE the package is required. A package whose native
 * module is missing throws while it is evaluated, and in development Metro reports
 * that throw on screen even though the `try` below catches it.
 */

import { requireOptionalNativeModule } from 'expo';

// Every package below is loaded with `require`: a static import is evaluated before any
// check here could run.
/* eslint-disable @typescript-eslint/no-require-imports */

type Haptics = typeof import('expo-haptics');
type Localization = typeof import('expo-localization');
type ScreenOrientation = typeof import('expo-screen-orientation');

/**
 * The package `load` requires, or null when this build lacks its native module
 * `nativeName` (the name the package passes to `requireNativeModule`).
 */
export function optionalNative<T>(nativeName: string, load: () => T): T | null {
  try {
    if (!requireOptionalNativeModule(nativeName)) return null;
    return load();
  } catch {
    return null;
  }
}

const haptics = optionalNative<Haptics>('ExpoHaptics', () => require('expo-haptics'));
const localization = optionalNative<Localization>('ExpoLocalization', () =>
  require('expo-localization'),
);
const orientation = optionalNative<ScreenOrientation>('ExpoScreenOrientation', () =>
  require('expo-screen-orientation'),
);

/** A light tick for a selection change (a tab, a segment). Silent when unavailable. */
export function selectionTick(): void {
  void haptics?.selectionAsync().catch(() => undefined);
}

/** A firmer tick for starting or ending something (the microphone). */
export function impactTick(): void {
  void haptics?.impactAsync(haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
}

/** The phone's languages as BCP 47 tags, most preferred first; empty when unknown. */
export function deviceLanguageTags(): string[] {
  try {
    return localization?.getLocales().map((entry) => entry.languageTag) ?? [];
  } catch {
    return [];
  }
}

type Clipboard = typeof import('expo-clipboard');

const clipboard = optionalNative<Clipboard>('ExpoClipboard', () => require('expo-clipboard'));

/** Copies `text`; false when the clipboard is unavailable or refuses. */
export async function copyText(text: string): Promise<boolean> {
  if (!clipboard) return false;
  try {
    await clipboard.setStringAsync(text);
    return true;
  } catch {
    return false;
  }
}

type KeepAwake = typeof import('expo-keep-awake');

const keepAwake = optionalNative<KeepAwake>('ExpoKeepAwake', () => require('expo-keep-awake'));

const KEEP_AWAKE_TAG = 'chatofy';

/** Keeps the screen on while `on`, so a conversation is not cut by the phone sleeping. */
export function setKeepAwake(on: boolean): void {
  if (!keepAwake) return;
  if (on) void keepAwake.activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
  else void keepAwake.deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
}

/**
 * Holds the app upright. `app.json` leaves the orientation open (`default`) so one
 * view can turn landscape later, and on iOS the orientation plugin's
 * `initialOrientation` still starts portrait. That setting is iOS only: Android's
 * manifest says `unspecified`, so without this lock every screen would rotate with
 * the phone. A client built before the module was added keeps its portrait manifest,
 * so there is nothing to lock there.
 */
export function lockPortrait(): void {
  void orientation?.lockAsync(orientation.OrientationLock.PORTRAIT_UP).catch(() => undefined);
}

/** Whether the phone can be turned by the app: false on a client without the module. */
export const canTurnScreen = orientation !== null;

/** Lets the caption view follow the phone sideways, or puts the app back upright. */
export function setLandscapeAllowed(allowed: boolean): void {
  if (!allowed) {
    lockPortrait();
    return;
  }
  void orientation?.lockAsync(orientation.OrientationLock.DEFAULT).catch(() => undefined);
}
