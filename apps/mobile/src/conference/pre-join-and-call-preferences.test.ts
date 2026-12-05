import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultUserPreferences } from '@chatofy/types';
import { activeCall, forgetActiveCall, rememberActiveCall } from './active-call.ts';
import {
  applyTrackVolume,
  callPreferencesPatch,
  volumePercent,
  type VolumeTrack,
} from './call-preferences.ts';
import {
  everyLanguageVoicePatch,
  meetingLegVoice,
  meetingVoiceLanguages,
  shownMeetingVoice,
} from './meeting-voice.ts';
import {
  canJoinMeeting,
  meetingLanguage,
  meetingLanguageToSave,
  micMeterLevel,
  pickerDevices,
} from './pre-join-choice.ts';

describe('meetingLanguage', () => {
  it('prefers the pick, then the stored language once the account is read, then Vietnamese', () => {
    assert.equal(meetingLanguage('zh', 'en', true), 'zh');
    assert.equal(meetingLanguage(null, 'en', true), 'en');
    assert.equal(meetingLanguage(null, null, true), 'vi');
  });

  it('ignores a stored language until the preferences are the account’s own', () => {
    assert.equal(meetingLanguage(null, 'en', false), 'vi');
  });

  it('saves only a language the account does not already have', () => {
    assert.equal(meetingLanguageToSave('en', 'en'), null);
    assert.equal(meetingLanguageToSave('en', null), 'en');
    assert.equal(meetingLanguageToSave('zh', 'vi'), 'zh');
  });
});

describe('canJoinMeeting', () => {
  it('needs a name that is not only spaces, and only one press', () => {
    assert.equal(canJoinMeeting('Lan', false), true);
    assert.equal(canJoinMeeting('   ', false), false);
    assert.equal(canJoinMeeting('Lan', true), false);
  });
});

describe('pickerDevices', () => {
  const devices = [
    { deviceId: '0', kind: 'videoinput', label: 'Front' },
    { deviceId: '1', kind: 'videoinput', label: 'Back' },
    { deviceId: 'default', kind: 'videoinput', label: 'Default' },
    { deviceId: '', kind: 'videoinput', label: 'No id' },
    { deviceId: 'audio-1', kind: 'audioinput', label: 'Audio' },
  ];

  it('lists the devices of one kind, without the system default or an empty id', () => {
    assert.deepEqual(
      pickerDevices(devices, 'videoinput').map((d) => d.label),
      ['Front', 'Back'],
    );
    assert.deepEqual(
      pickerDevices(devices, 'audioinput').map((d) => d.label),
      ['Audio'],
    );
  });
});

describe('micMeterLevel', () => {
  it('is 0 for silence and for no samples', () => {
    assert.equal(micMeterLevel(new Float32Array(256)), 0);
    assert.equal(micMeterLevel(new Float32Array(0)), 0);
  });

  it('scales the RMS by four and caps it at 1', () => {
    assert.ok(Math.abs(micMeterLevel(new Float32Array(64).fill(0.1)) - 0.4) < 1e-6);
    assert.equal(micMeterLevel(new Float32Array(64).fill(0.9)), 1);
  });
});

describe('meeting voice', () => {
  const prefs = defaultUserPreferences();

  it('shows the first language’s setup', () => {
    assert.equal(shownMeetingVoice(prefs).gender, prefs.voices.vi?.gender ?? 'female');
  });

  it('writes a change into every language, and nothing when nothing changes', () => {
    const shown = shownMeetingVoice(prefs);
    const other = shown.gender === 'male' ? 'female' : 'male';
    const patch = everyLanguageVoicePatch(prefs, { gender: other, voice: undefined });
    assert.deepEqual(Object.keys(patch?.voices ?? {}).sort(), ['en', 'vi', 'zh']);
    assert.ok(Object.values(patch?.voices ?? {}).every((v) => v?.gender === other));
    assert.equal(everyLanguageVoicePatch(prefs, { gender: shown.gender }), null);
  });

  it('snaps a speed onto the offered rates', () => {
    const patch = everyLanguageVoicePatch(prefs, { speed: 1.5 });
    assert.ok(Object.values(patch?.voices ?? {}).every((v) => v?.speed === 1.5));
  });

  it('translates a speaker into every other language, with the account’s setup', () => {
    assert.deepEqual(meetingVoiceLanguages('en'), ['vi', 'zh']);
    const voice = meetingLegVoice(
      { ...prefs, voices: { vi: { gender: 'male', speed: 1.25 } } },
      'en',
    );
    assert.equal(voice.voiceGender, 'male');
    assert.equal(voice.speed, 1.25);
    assert.deepEqual(Object.keys(voice.voiceByLanguage ?? {}), ['vi', 'zh']);
  });
});

describe('call preferences', () => {
  it('clamps the original-voices volume it writes', () => {
    assert.deepEqual(callPreferencesPatch({ originalVolume: 1.4 }), {
      call: { originalVolume: 1 },
    });
    assert.deepEqual(callPreferencesPatch({ captions: false }), { call: { captions: false } });
    assert.equal(volumePercent(0.456), '46%');
  });

  it('sets a volume once per track, again on a change, and forgets gone tracks', () => {
    const calls: string[] = [];
    const track = (id: string): VolumeTrack => ({
      id,
      setVolume: (v) => calls.push(`${id}=${v}`),
    });
    const applied = new Map<string, number>();
    applyTrackVolume([track('a'), track('b')], applied, 0.5);
    applyTrackVolume([track('a'), track('b')], applied, 0.5);
    applyTrackVolume([track('a')], applied, 0.2);
    assert.deepEqual(calls, ['a=0.5', 'b=0.5', 'a=0.2']);
    assert.deepEqual([...applied.keys()], ['a']);
  });

  it('keeps going past a track that refuses', () => {
    const applied = new Map<string, number>();
    const broken: VolumeTrack = {
      id: 'x',
      setVolume: () => {
        throw new Error('ended');
      },
    };
    applyTrackVolume([broken], applied, 1);
    assert.equal(applied.has('x'), false);
  });
});

describe('active call', () => {
  it('remembers one room and forgets it, or only when it is that room', () => {
    rememberActiveCall('room-a');
    forgetActiveCall('room-b');
    assert.equal(activeCall(), 'room-a');
    forgetActiveCall('room-a');
    assert.equal(activeCall(), null);
    rememberActiveCall('room-c');
    forgetActiveCall();
    assert.equal(activeCall(), null);
  });
});
