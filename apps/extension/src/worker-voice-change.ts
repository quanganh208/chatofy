import { languageCodeSchema, type LanguageCode } from '@chatofy/types';
import type { CaptureSettings, CaptureVoicePatch, ExtensionMessage } from './messages';
import { outboundPairOf } from './outbound-language-pair';
import { parseVoicePatch, withVoicePatch, type SyncedChange } from './preferences-mapping';

/**
 * The worker's half of a voice change: keep it when asked to, and hand the
 * running capture both legs' voices so it applies them in place.
 *
 * Lives outside `entrypoints/background.ts` so the rules can be tested: only a
 * kept change (`persist`) is written, so one slider drag is one account write;
 * every change, kept or not, reaches a running capture, so the drag is heard as
 * it moves; and changes are handled one at a time, so a drag position that
 * resolved late can never land after the value the reader let go on.
 */

export type OffscreenVoiceMessage = Extract<ExtensionMessage, { to: 'offscreen'; type: 'voice' }>;

export interface WorkerVoiceChangeDeps {
  /** The running call's settings: its own pair, and that pair's voices. */
  loadSettings: () => Promise<CaptureSettings>;
  /** Into the cache and the pending slot, no network. True when anything changed. */
  record: (change: SyncedChange) => Promise<boolean>;
  /** Send what the pending slot holds to the account. */
  sendPending: (apiBaseUrl: string) => Promise<void>;
  /** After a kept change: show it on the surfaces that read the cached settings. */
  afterRecorded: () => Promise<void>;
  /**
   * True while the offscreen document holds a capture, including one that is
   * still starting: a start reports itself running only after its token,
   * context hints and tab are open, and a change in that window must still
   * reach it (offscreen keeps it for the legs it has not built yet).
   */
  isCapturing: () => boolean;
  sendToOffscreen: (message: OffscreenVoiceMessage) => void;
}

/** A `voice` message as it arrives: from any of this extension's contexts, so unchecked. */
export interface RawVoiceMessage {
  patch: unknown;
  persist: unknown;
  language?: unknown;
}

export interface WorkerVoiceChange {
  handle: (message: RawVoiceMessage) => Promise<void>;
  /**
   * Hand the capture the voices stored now. Called once a start has sent
   * `begin`: that message carries the settings read before the hand-over, so a
   * change recorded since — or forwarded ahead of `begin` and overwritten by
   * it — would otherwise never reach the capture. Queued behind any change in
   * flight, so it cannot land after a newer one.
   */
  sendCurrent: () => Promise<void>;
}

export function createWorkerVoiceChange(deps: WorkerVoiceChangeDeps): WorkerVoiceChange {
  let queue: Promise<unknown> = Promise.resolve();

  const enqueue = (task: () => Promise<void>): Promise<void> => {
    const run = queue.then(task);
    queue = run.catch(() => undefined);
    return run;
  };

  /**
   * Resolves once the change is live and, when kept, saved. The save runs
   * outside the queue, so the next drag position is not held behind a request.
   */
  async function handle(message: RawVoiceMessage): Promise<void> {
    let accountSave: Promise<void> = Promise.resolve();
    const live = enqueue(async () => {
      // Field by field: one unreadable field from a content script drops that
      // field, not the whole change.
      const patch = parseVoicePatch(message.patch);
      if (patch === null) return;
      const parsedLanguage = languageCodeSchema.safeParse(message.language);
      const language = parsedLanguage.success ? parsedLanguage.data : undefined;

      if (message.persist === true) {
        // "The meeting's voice" is the voice of the language the running call is
        // read in, which a room's own pair can make different from the account's.
        const voiceLanguage = language ?? (await deps.loadSettings()).languagePair.target;
        const recorded = await deps.record({ voice: patch, voiceLanguage });
        if (recorded) {
          const settings = await deps.loadSettings();
          accountSave = deps.sendPending(settings.apiBaseUrl).catch((error: unknown) => {
            console.warn('Could not save preferences to your account.', error);
          });
          await deps.afterRecorded();
        }
      }

      if (!deps.isCapturing()) return;
      // From the cache, which a kept change has just been written into, with the
      // patch laid over it for one that is not kept (a value still being dragged).
      const settings = await deps.loadSettings();
      deps.sendToOffscreen({
        to: 'offscreen',
        type: 'voice',
        ...liveVoicesOf(settings, patch, language),
      });
    });
    await live;
    await accountSave;
  }

  const sendCurrent = (): Promise<void> =>
    enqueue(async () => {
      if (!deps.isCapturing()) return;
      const { voice, outboundVoice } = await deps.loadSettings();
      deps.sendToOffscreen({ to: 'offscreen', type: 'voice', voice, outboundVoice });
    });

  return { handle, sendCurrent };
}

/**
 * Both legs' voices with `patch` applied to the one `language` names: the
 * meeting's when absent or the pair's target, the user's own when it is the
 * outbound target. A language neither leg speaks changes neither.
 */
export function liveVoicesOf(
  settings: Pick<CaptureSettings, 'languagePair' | 'voice' | 'outboundVoice'>,
  patch: CaptureVoicePatch,
  language: LanguageCode | undefined,
): Pick<OffscreenVoiceMessage, 'voice' | 'outboundVoice'> {
  const { languagePair, voice, outboundVoice } = settings;
  if (language === undefined || language === languagePair.target) {
    return { voice: withVoicePatch(voice, patch), outboundVoice };
  }
  if (language === outboundPairOf(languagePair).target) {
    return { voice, outboundVoice: withVoicePatch(outboundVoice, patch) };
  }
  return { voice, outboundVoice };
}
