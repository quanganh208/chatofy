/**
 * The translate conversation's microphone, which also keeps a recording of it: the
 * same native recorder the session reads PCM from, writing an M4A file beside the
 * stream, as web taps its microphone stream with a `MediaRecorder`.
 *
 * The recording is never the transcript's concern. A phone whose encoder refuses the
 * file still translates exactly as before; it just has no recording to upload.
 *
 * A pause pauses the file, as web pauses its `MediaRecorder`: Paused tells the reader
 * the microphone is off, so nothing said then may reach the recording kept in
 * History. The recorder is paused as a whole (its PCM stops too, which the paused
 * session ignores anyway), and resumed before the session listens again. Positions in
 * the file therefore leave the pauses out, like every stored offset.
 *
 * The recorder's start result is checked here: a microphone held by another app, or
 * no input at all, answers with an error rather than a throw, and a start that
 * "succeeded" into silence is a conversation that never hears anybody.
 */

import type { MicProcessing } from '@chatofy/types';
import { HISTORY_LIMITS } from '@chatofy/types';
import {
  AudioManager,
  AudioRecorder as RNAudioRecorder,
  BitDepth,
  FileDirectory,
  FileFormat,
  FlacCompressionLevel,
  IOSAudioQuality,
} from 'react-native-audio-api';
import {
  NativePcmRecorder,
  type NativeRecorderApi,
  type NativeRecorderHandle,
} from '@/conference/native-pcm-recorder';

/** A finished recording on this phone's disk, with the recorder's own timings. */
export interface ConversationRecording {
  uri: string;
  durationMs: number;
  /** When the recorder started, epoch ms: the origin of every position in it. */
  startedAtMs: number;
}

/** Speech at the bitrate web records at, so the same conversation fits the same cap. */
const FILE_PRESET = {
  bitRate: HISTORY_LIMITS.AUDIO_RECORDER_BITS_PER_SECOND,
  sampleRate: 16_000,
  bitDepth: BitDepth.Bit16,
  iosQuality: IOSAudioQuality.Low,
  flacCompressionLevel: FlacCompressionLevel.L0,
};

/** What the recorder wrapper reports back, held outside the class so the api can reach it. */
class RecordingLog {
  fileName = 'conversation';
  startedAtMs: number | null = null;
  finished: ConversationRecording | null = null;
  /** The recorder writing this run's file, while it runs; null without a file. */
  filing: RNAudioRecorder | null = null;
}

function startError(message: string): Error {
  return new Error(`recorder start failed: ${message}`);
}

function recordingApi(log: RecordingLog): NativeRecorderApi {
  return {
    configureSession: (mic) =>
      AudioManager.setSystemOptions({
        ios: {
          category: 'playAndRecord',
          mode: mic.echoCancellation ? 'videoChat' : 'default',
          options: ['defaultToSpeaker', 'allowBluetoothHFP'],
        },
      }),
    deactivateSession: () => AudioManager.setAudioSessionActivity(false),
    requestPermission: () => AudioManager.requestRecordingPermissions(),
    createRecorder: (mic: MicProcessing): NativeRecorderHandle => {
      const recorder = new RNAudioRecorder({
        androidInputPreset: mic.echoCancellation ? 'voiceCommunication' : 'voiceRecognition',
        iosVoiceProcessing: mic.echoCancellation,
      });
      let filing = false;
      try {
        recorder.enableFileOutput({
          format: FileFormat.M4A,
          preset: FILE_PRESET,
          directory: FileDirectory.Cache,
          fileName: log.fileName,
          channelCount: 1,
        });
        filing = true;
      } catch (err) {
        console.log(`[translate] recording unavailable: ${String(err)}`);
      }
      return {
        onAudioReady: (options, callback) => recorder.onAudioReady(options, callback),
        clearOnAudioReady: () => recorder.clearOnAudioReady(),
        start: async () => {
          let result = await recorder.start();
          // A file the encoder cannot open must not cost the conversation: try again
          // without it, and only a second refusal is the microphone's.
          if (result.status === 'error' && filing) {
            console.log(`[translate] recording refused at start: ${result.message}`);
            filing = false;
            await recorder.disableFileOutput();
            result = await recorder.start();
          }
          if (result.status === 'error') throw startError(result.message);
          if (filing) {
            log.startedAtMs = Date.now();
            log.filing = recorder;
          }
          return result;
        },
        stop: async () => {
          log.filing = null;
          // Read before the await: a next run's `prepare` may reset it meanwhile.
          const began = log.startedAtMs;
          const result = await recorder.stop();
          if (result.status === 'success' && filing && began !== null) {
            const uri = result.paths[0];
            if (uri) {
              log.finished = {
                uri,
                durationMs: Math.max(0, Math.round(result.duration * 1000)),
                startedAtMs: began,
              };
            }
          }
          return result;
        },
      };
    },
    log: (message) => console.log(message),
  };
}

export class RecordingAudioCapture extends NativePcmRecorder {
  private readonly log: RecordingLog;

  constructor(mic: () => MicProcessing) {
    const log = new RecordingLog();
    super(recordingApi(log), mic);
    this.log = log;
  }

  /** Before a run starts: names its file and forgets the last run's recording. */
  prepare(conversationId: string): void {
    this.log.fileName = `conversation-${conversationId}`;
    this.log.startedAtMs = null;
    this.log.finished = null;
  }

  /** When this run's recorder started, or null before the microphone opened. */
  get startedAtMs(): number | null {
    return this.log.startedAtMs;
  }

  /** Pauses the file with the conversation; nothing without one. */
  async pauseFile(): Promise<void> {
    const recorder = this.log.filing;
    if (!recorder || recorder.isPaused()) return;
    try {
      await recorder.pause();
    } catch (err) {
      console.log(`[translate] recording not paused: ${String(err)}`);
    }
  }

  /** Resumes the file; awaited before the session listens again. */
  async resumeFile(): Promise<void> {
    const recorder = this.log.filing;
    if (!recorder?.isPaused()) return;
    try {
      await recorder.resume();
    } catch (err) {
      console.log(`[translate] recording not resumed: ${String(err)}`);
    }
  }

  /** The finished recording, once the recorder has stopped; null without one. */
  takeRecording(): ConversationRecording | null {
    const finished = this.log.finished;
    this.log.finished = null;
    return finished;
  }
}
