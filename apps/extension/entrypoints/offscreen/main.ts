import { asLocale } from '@chatofy/i18n';
import { pcm16ToBase64, RelayPlaybackSink } from '@chatofy/realtime-client';
import { applyLocale } from '../../src/i18n';
import { createLanguagePairSession } from '../../src/language-pair-session';
import { EchoMonitor } from '../../src/echo-monitor';
import { MeetingCapture } from '../../src/meeting-capture';
import { openGatedMicrophone } from '../../src/outbound-mic';
import {
  requestCaptureToken,
  requestContextHints,
  type SendToWorker,
} from '../../src/offscreen-worker-requests';
import { openTabAudio } from '../../src/tab-audio-source';
import { VoiceHold } from '../../src/outbound-voice-lease';
import { forContext } from '../../src/messages';
import type { OutboundCommand } from '../../src/outbound-channel';
import { readerMessage } from '../../src/reader-facing-error';

/**
 * The offscreen document: the browser half of the audio graph.
 *
 * Chrome APIs, Web Audio globals and `chrome.runtime` messaging, and nothing
 * else. Which thing is opened when, what a failure costs, and what a teardown
 * releases all live in {@link MeetingCapture} — those are ordering decisions, and
 * ordering was wrong three separate ways while they were tangled up with the
 * browser here where no test could reach them.
 */

const WORKLET_PATH = 'worklets/mic-capture-processor.js';

const send = (message: unknown) => {
  void chrome.runtime.sendMessage(message).catch(() => undefined);
};

/** A request the worker answers: the reply is what `sendMessage` resolves to. */
const askWorker: SendToWorker = (message) => chrome.runtime.sendMessage(message);

const sendOutbound = (command: OutboundCommand) =>
  send({ to: 'worker', type: 'outbound.command', command });

const capture = new MeetingCapture({
  createContext: () => new AudioContext(),
  openTab: openTabAudio,
  openMicrophone: openGatedMicrophone,
  createEcho: (deps) => new EchoMonitor(deps),
  createSession: createLanguagePairSession,
  // The relay into the meeting page. This document may only use
  // `chrome.runtime`, so every frame goes offscreen → worker → tab → page.
  // Base64 rather than a typed array because `chrome.runtime` messages are
  // JSON — an `Int16Array` arrives as an object with numeric keys.
  createPageSink: (onTurnDrained) =>
    new RelayPlaybackSink({
      sendAudio: (turnKey, samples, sampleRate) =>
        sendOutbound({
          type: 'chatofy:audio',
          turnKey,
          payload: pcm16ToBase64(samples),
          sampleRate,
        }),
      sendDrop: (turnKey) => sendOutbound({ type: 'chatofy:drop', turnKey }),
      sendSilence: () => sendOutbound({ type: 'chatofy:silence' }),
      onTurnDrained,
    }),
  // Same relay, different lifetime: this one is held for the whole session and
  // renewed, so a document that dies gives the user their microphone back.
  holdOutboundVoice: new VoiceHold({
    send: (mine) =>
      send({ to: 'worker', type: 'outbound.command', command: { type: 'chatofy:voice', mine } }),
  }),
  // Read per capture, not held: the popup can sign out between meetings.
  //
  // Renewed as well as read. An access token lives fifteen minutes now, and an
  // extension sits idle between meetings for far longer — the stale one would be
  // refused at the socket's HTTP upgrade, before a socket exists to carry a
  // reason, leaving the user a connection error with nothing to act on.
  // Asked of the worker, never read here: the token and its renewal live in
  // `chrome.storage`, which does not exist in an offscreen document
  // (`offscreen-worker-requests.ts`).
  loadAccessToken: () => requestCaptureToken(askWorker),
  // The selected AI Context, resolved ONCE per capture into the hints both
  // legs run under. Read per capture rather than held, like the token
  // above: the library can change between meetings, and a context deleted since
  // the popup last listed it must read as "no context" rather than as an error.
  // A failure is "no context", so a meeting can always start.
  loadContextHints: (settings) => requestContextHints(askWorker, settings.contextId),
  workletUrl: chrome.runtime.getURL(WORKLET_PATH),
  onStatus: (status) => send({ to: 'worker', type: 'status', status }),
  onTranscript: (lines) => send({ to: 'worker', type: 'transcript', lines }),
  onLanguageMismatch: (hint) => send({ to: 'worker', type: 'languageMismatch', hint }),
});

chrome.runtime.onMessage.addListener((message) => {
  const forOffscreen = forContext(message, 'offscreen');
  if (!forOffscreen) return;

  if (forOffscreen.type === 'begin') {
    // This document cannot read the stored language, so the worker sends the one
    // it speaks; applied before anything is said, and kept for the whole capture.
    const language = asLocale(forOffscreen.locale);
    if (language) applyLocale(language);
    capture
      .begin(forOffscreen.streamId, forOffscreen.settings, forOffscreen.patched)
      .catch((err: unknown) => {
        // Kept for whoever reads this document's console; the reader is told in
        // their own language, never in the English the error may carry.
        console.warn('[chatofy] capture failed to start', err);
        capture.noteStartFailure(readerMessage(err, 'common.realtime.startFailed'));
        void capture.end().then(() => capture.reportStatus());
      });
    return;
  }

  if (forOffscreen.type === 'outbound.transmitting') {
    capture.setTransmitting(forOffscreen.transmitting);
    return;
  }

  if (forOffscreen.type === 'voice') {
    // Applied in place: volume now, the rest from each leg's next turn. Never a
    // reopen, which would cost the reader the turns in flight.
    capture.setVoice(forOffscreen.voice, forOffscreen.outboundVoice);
    return;
  }

  if (forOffscreen.type === 'status.query') {
    capture.reportStatus();
    return;
  }

  // Named, not a fall-through. Every unrecognised message used to mean "stop",
  // which made adding any new message to this context a way to silently end a
  // live capture — the kind of trap that is only found once.
  if (forOffscreen.type === 'end') {
    void capture.stop();
  }
});
