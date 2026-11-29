import type { MessageKey } from '@chatofy/i18n';
import { microphoneFailureKey } from '../microphone-failure';
import { microphonePermission } from '../microphone-permission';

/**
 * Raising Chrome's microphone prompt from an extension tab, and reading the answer.
 *
 * Why a tab has to ask is in `src/microphone-permission.ts`: the offscreen document
 * opens every microphone this extension uses and cannot raise the prompt, and the
 * popup closes when the prompt takes focus. The microphone page and the welcome
 * page's microphone step are both tabs, so both ask through this.
 *
 * The stream is thrown away at once. The grant is the whole product of the call —
 * it is stored against the extension's origin and outlives the track — and while a
 * track lives Chrome shows its recording indicator over a page recording nothing.
 */

export type MicrophoneOutcome =
  | { kind: 'granted' }
  | {
      kind: 'failed';
      /** What to tell the reader. */
      message: MessageKey;
      /**
       * Chrome holds a standing refusal and will not ask again, so the reader has
       * to clear it in Chrome's settings. A prompt they just dismissed is not that:
       * asking again shows it again.
       */
      blocked: boolean;
    };

export async function requestMicrophone(
  media: Pick<MediaDevices, 'getUserMedia'> = navigator.mediaDevices,
  permission: () => Promise<PermissionState> = microphonePermission,
): Promise<MicrophoneOutcome> {
  try {
    const stream = await media.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return { kind: 'granted' };
  } catch (error) {
    // The browser's message is English in every locale; the console keeps it and
    // the page says the sentence for the kind of failure.
    console.warn('[chatofy] microphone request failed', error);
    return {
      kind: 'failed',
      message: microphoneFailureKey(error),
      blocked: (await permission()) === 'denied',
    };
  }
}
