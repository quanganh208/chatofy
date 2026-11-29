import { describe, expect, it } from 'vitest';
import { canStart, firstOpenStep, missingRequiredStep, type SetupProgress } from './setup-progress';

const done: SetupProgress = {
  noticeSeen: true,
  signedIn: true,
  microphoneDecided: true,
  defaultsChosen: true,
};

describe('setup progress', () => {
  it('needs the notice before anything else', () => {
    const progress = { ...done, noticeSeen: false, signedIn: false };
    expect(canStart(progress)).toBe(false);
    expect(missingRequiredStep(progress)).toBe('notice');
    expect(firstOpenStep(progress)).toBe('notice');
  });

  it('needs an account once the notice is read', () => {
    const progress = { ...done, signedIn: false };
    expect(canStart(progress)).toBe(false);
    expect(missingRequiredStep(progress)).toBe('signIn');
  });

  it('lets capture start with the optional steps still open', () => {
    const progress = { ...done, microphoneDecided: false, defaultsChosen: false };
    expect(canStart(progress)).toBe(true);
    expect(missingRequiredStep(progress)).toBeNull();
    expect(firstOpenStep(progress)).toBe('microphone');
  });

  it('has nothing open once every step is behind the reader', () => {
    expect(firstOpenStep(done)).toBeNull();
  });
});
