/**
 * Values the translate session's callbacks read when they run, long after the render
 * that built them: one mutable holder that lives as long as the screen. A holder rather
 * than refs, because the session is built once in an initializer.
 */

import { DEFAULT_MIC_PROCESSING, type LanguageCode, type MicProcessing } from '@chatofy/types';
import type { ServerEvent } from '@chatofy/types';
import type { NativeTranslateAudioSink } from './native-translate-audio-sink';

export class SessionEnv {
  token = '';
  sink: NativeTranslateAudioSink | null = null;
  /** The processing chain of the run being started: the recorder and the duplex both read it. */
  mic: MicProcessing = DEFAULT_MIC_PROCESSING;
  /** Bumped by every stop, so a start still waiting for its token can tell it was left. */
  stops = 0;
  /** The history id of the run being started, sent on every turn start to label its credit usage. */
  conversationId: string | undefined;
  /** Whether this run opened a turn; a credit refusal before one is a refused start. */
  turnOpened = false;
  /** A language's playback volume (the untagged stage's when absent), read as a stage is built. */
  volumeFor: (language?: LanguageCode) => number = () => 1;

  setToken(token: string): void {
    this.token = token;
  }

  setSink(sink: NativeTranslateAudioSink | null): void {
    this.sink = sink;
  }

  setMic(mic: MicProcessing): void {
    this.mic = mic;
  }

  setVolumeReader(read: (language?: LanguageCode) => number): void {
    this.volumeFor = read;
  }

  noteStop(): void {
    this.stops += 1;
  }

  setConversationId(id: string): void {
    this.conversationId = id;
  }

  /** A run starting over has opened no turn yet. */
  resetCredits(): void {
    this.turnOpened = false;
  }

  /**
   * The session hands every server event here BEFORE it reports a server error to
   * `onError`, so a credit refusal knows whether any turn had opened.
   */
  observe(event: ServerEvent): void {
    if (event.type === 'server.session.ready') this.turnOpened = true;
  }
}
