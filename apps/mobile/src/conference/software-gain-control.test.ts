import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SoftwareGainControl } from './software-gain-control.ts';

/** One ~21 ms buffer of a 200 Hz tone at the given RMS. */
function tone(rms: number, length = 1024): Float32Array {
  const amplitude = rms * Math.SQRT2;
  return Float32Array.from(
    { length },
    (_, i) => amplitude * Math.sin((2 * Math.PI * 200 * i) / 48000),
  );
}

function rms(samples: Float32Array): number {
  let sum = 0;
  for (const v of samples) sum += v * v;
  return Math.sqrt(sum / samples.length);
}

/** The speech gate opens at its noise floor (at least 0.004) plus this margin. */
const GATE_OPENS_AT = 0.004 + 0.018;

describe('SoftwareGainControl', () => {
  it('lifts quiet phone speech over the speech gate', () => {
    const agc = new SoftwareGainControl();
    // Speech shouted at a Galaxy A13 measured 0.007–0.013 RMS.
    let out: Float32Array = new Float32Array();
    for (let i = 0; i < 5; i++) out = agc.process(tone(0.01));
    assert.ok(rms(out) > GATE_OPENS_AT * 2, `output ${rms(out)}`);
  });

  it('leaves a quiet room alone before anyone speaks', () => {
    const agc = new SoftwareGainControl();
    let out: Float32Array = new Float32Array();
    for (let i = 0; i < 200; i++) out = agc.process(tone(0.0008));
    assert.equal(agc.currentGain, 1);
    assert.ok(Math.abs(rms(out) - 0.0008) < 0.0001);
  });

  it('keeps room noise under the gate after speech, at the gain cap', () => {
    const agc = new SoftwareGainControl();
    for (let i = 0; i < 5; i++) agc.process(tone(0.01));
    let out: Float32Array = new Float32Array();
    for (let i = 0; i < 1000; i++) out = agc.process(tone(0.0008));
    assert.ok(agc.currentGain <= 5);
    assert.ok(rms(out) < GATE_OPENS_AT, `noise ${rms(out)}`);
  });

  it('never cuts speech that is already loud, and never clips past the ceiling', () => {
    const agc = new SoftwareGainControl();
    const out = agc.process(tone(0.3));
    assert.equal(agc.currentGain, 1);
    assert.ok(Math.abs(rms(out) - 0.3) < 0.01);

    const quietThenLoud = new SoftwareGainControl();
    for (let i = 0; i < 5; i++) quietThenLoud.process(tone(0.01));
    for (let i = 0; i < 20; i++) {
      const burst = quietThenLoud.process(tone(0.5));
      assert.ok(Math.max(...Array.from(burst, Math.abs)) <= Math.fround(0.98));
    }
    assert.equal(
      quietThenLoud.currentGain,
      1,
      'a loud speaker is brought back to unity within ~0.4 s',
    );
  });

  it('keeps a whole sentence over the gate when a few syllables are far louder', () => {
    // Per-buffer RMS a Galaxy A13 captured (VOICE_COMMUNICATION) while a laptop
    // speaker beside it played "Thanks, and what is the Wi-Fi password?": words at
    // 0.005–0.015, plosives up to 0.07. Gain that followed the peaks left most
    // words under the gate and the turn was cut after "Thanks, and".
    const measured = [
      0.0036, 0.0072, 0.0076, 0.0042, 0.0141, 0.0185, 0.0187, 0.0153, 0.0116, 0.0088, 0.0055,
      0.0026, 0.0016, 0.0009, 0.0028, 0.0179, 0.0558, 0.0676, 0.0744, 0.0558, 0.0539, 0.0385,
      0.0276, 0.0141, 0.0028, 0.0012, 0.0011, 0.0008, 0.0007, 0.0009, 0.0055, 0.0068, 0.0076,
      0.0076, 0.008, 0.0092, 0.0104, 0.0105, 0.0117, 0.0094, 0.0053, 0.0027, 0.0026, 0.0027, 0.0026,
      0.0025, 0.0037, 0.0026, 0.0022, 0.0014, 0.0015, 0.0018, 0.0021, 0.0021, 0.0014, 0.0017,
      0.0029, 0.0062, 0.0085, 0.0087, 0.0047, 0.0038, 0.0051, 0.006, 0.0139, 0.0435, 0.0549, 0.0262,
      0.0057, 0.0036, 0.0097, 0.0085, 0.0063, 0.0049, 0.0028, 0.0021, 0.002, 0.0031, 0.0057, 0.006,
      0.0113, 0.017, 0.015, 0.0069, 0.0085, 0.0047, 0.0075, 0.0066, 0.0067, 0.0028, 0.0143, 0.0119,
      0.0098, 0.0087, 0.0069, 0.0019, 0.0015, 0.0021, 0.0016, 0.0054, 0.0104, 0.0081, 0.0053,
      0.0074, 0.0065, 0.0572, 0.0451, 0.0086, 0.0025, 0.0013, 0.0041, 0.0051, 0.0052, 0.0056,
      0.0041,
    ];
    const agc = new SoftwareGainControl();
    const loud = measured.map((level) => rms(agc.process(tone(level))) > GATE_OPENS_AT);
    const first = loud.indexOf(true);
    const last = loud.lastIndexOf(true);
    let longestQuiet = 0;
    let run = 0;
    for (let i = first; i <= last; i++) {
      run = loud[i] ? 0 : run + 1;
      longestQuiet = Math.max(longestQuiet, run);
    }
    // The gate ends a turn after 500 ms under its threshold: 24 buffers of ~21 ms.
    assert.ok(longestQuiet < 24, `the sentence went quiet for ${longestQuiet} buffers`);
  });

  it('does not modify the buffer it is given', () => {
    const input = tone(0.01);
    const copy = Float32Array.from(input);
    new SoftwareGainControl().process(input);
    assert.deepEqual(input, copy);
  });
});
