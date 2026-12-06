/**
 * Automatic gain control for the native microphone, in software.
 *
 * The shared speech gate (`@chatofy/realtime-client`) opens on an absolute
 * level: about 0.022 RMS over its noise floor. A browser reaches that because
 * `getUserMedia` runs its own gain control (`autoGainControl: true`). The native
 * recorder has none: on a Galaxy A13 the VOICE_COMMUNICATION path delivered
 * speech shouted at the phone at 0.007–0.013 RMS, so the gate never opened and
 * nothing was ever sent. This stage brings speech up to the level the gate and
 * the recogniser were tuned on, and leaves silence alone.
 *
 * - The speech level is the running average of buffers loud enough to be more
 *   than room noise (~400 ms, up and down alike), so it follows the speaker's
 *   ordinary loudness, not the loudest syllable. Tracking peaks failed on a
 *   phone hearing a nearby speaker: plosives reached 0.07 RMS while the words
 *   sat at 0.005–0.015, so the gain stayed near 2, most of the sentence fell
 *   under the gate, and the turn was cut after its first word. The clip holds a
 *   loud syllable under the ceiling instead.
 * - Until the first such buffer the gain is 1, so a quiet room is not amplified
 *   into the gate before anyone speaks.
 * - The gain never cuts (minimum 1) and is capped at {@link MAX_GAIN}: noise at
 *   the cap stays well under the gate's margin.
 * - The gain moves linearly across each buffer, so a step makes no click.
 */

/**
 * About −24 dBFS: well over the gate (~0.022) for ordinary speech, without
 * lifting the residue echo cancellation leaves of the phone's own playback.
 */
const TARGET_RMS = 0.06;

/**
 * +14 dB. On the A13 the quietest words of a nearby speaker sat near 0.005 RMS,
 * which this lifts to the gate; room noise (0.0007) and the echo-cancelled
 * residue of the app's own speech (0.002–0.004) stay under it. At +20 dB that
 * residue opened the gate after every spoken translation and held it open.
 */
const MAX_GAIN = 5;

/**
 * A buffer under this RMS is room noise or playback residue, not speech, and
 * does not pull the level down.
 */
const MIN_SPEECH_RMS = 0.003;

/** Per-buffer step of the level toward a speech buffer's RMS: ~400 ms over ~21 ms buffers. */
const LEVEL_SMOOTHING = 0.05;

/**
 * Per-buffer decay of the tracked level (~21 ms buffers): it halves in about
 * 7 s, slow enough not to pump up within a pause.
 */
const LEVEL_RELEASE = 0.998;

/** Output stays inside this, whatever the gain. */
const CLIP = 0.98;

export class SoftwareGainControl {
  /** The tracked speech level; null until speech has been heard. */
  private level: number | null = null;
  private gain = 1;

  /** The gain applied at the end of the last buffer (for logs and tests). */
  get currentGain(): number {
    return this.gain;
  }

  /** Returns a new buffer; `input` is not modified. */
  process(input: Float32Array): Float32Array {
    const rms = rootMeanSquare(input);
    if (rms >= MIN_SPEECH_RMS) {
      this.level = this.level === null ? rms : this.level + (rms - this.level) * LEVEL_SMOOTHING;
    }
    if (this.level !== null) {
      this.level = Math.max(this.level * LEVEL_RELEASE, TARGET_RMS / MAX_GAIN);
    }
    const target =
      this.level === null ? 1 : Math.min(MAX_GAIN, Math.max(1, TARGET_RMS / this.level));

    const from = this.gain;
    const output = new Float32Array(input.length);
    const n = input.length;
    for (let i = 0; i < n; i++) {
      const g = from + ((target - from) * (i + 1)) / n;
      const v = (input[i] ?? 0) * g;
      output[i] = v > CLIP ? CLIP : v < -CLIP ? -CLIP : v;
    }
    this.gain = target;
    return output;
  }
}

function rootMeanSquare(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] ?? 0;
    sum += v * v;
  }
  return Math.sqrt(sum / samples.length);
}
