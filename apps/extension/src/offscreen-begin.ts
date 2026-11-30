import type { ExtensionMessage } from './messages';
import type { MeetingCapture } from './meeting-capture';
import { readerMessage } from './reader-facing-error';

/**
 * The offscreen document's half of a `begin`: run the start, and tell the
 * worker once how it ended.
 *
 * The answer is its own message, named by the start's id, because `status`
 * cannot say it: any live capture reports `capturing: true` whenever its
 * microphone is muted or a leg fails — the capture a start is replacing
 * included, and this one too from the moment its graph exists, before its
 * first leg runs. The worker waits for this answer to apply what changed while
 * the start was on its way (`capture-start-window.ts`).
 */

export type BeginMessage = Extract<ExtensionMessage, { to: 'offscreen'; type: 'begin' }>;
export type StartedMessage = Extract<ExtensionMessage, { to: 'worker'; type: 'capture.started' }>;

export async function beginCapture(
  capture: Pick<MeetingCapture, 'begin' | 'noteStartFailure' | 'end' | 'reportStatus'>,
  message: Pick<BeginMessage, 'streamId' | 'settings' | 'patched' | 'startId'>,
  send: (message: StartedMessage) => void,
): Promise<void> {
  const { startId } = message;
  try {
    await capture.begin(message.streamId, message.settings, message.patched);
  } catch (err: unknown) {
    // Kept for whoever reads this document's console; the reader is told in
    // their own language, never in the English the error may carry.
    console.warn('[chatofy] capture failed to start', err);
    capture.noteStartFailure(readerMessage(err, 'common.realtime.startFailed'));
    // A teardown that fails still ends in the answer: the worker must not wait
    // on a start that is over.
    await capture.end().catch(() => undefined);
    capture.reportStatus();
    send({ to: 'worker', type: 'capture.started', startId, ok: false });
    return;
  }
  send({ to: 'worker', type: 'capture.started', startId, ok: true });
}
