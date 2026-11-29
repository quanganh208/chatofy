import { describe, expect, it } from 'vitest';
import type { SetupProgress } from '../setup-progress';
import {
  nextView,
  previousStep,
  resolveWelcomeView,
  stepFromHash,
  stepNumber,
} from './welcome-step';

const fresh: SetupProgress = {
  noticeSeen: false,
  signedIn: false,
  microphoneDecided: false,
  defaultsChosen: false,
};
const ready: SetupProgress = { ...fresh, noticeSeen: true, signedIn: true };
const finished: SetupProgress = { ...ready, microphoneDecided: true, defaultsChosen: true };

describe('the welcome page’s step', () => {
  it('reads only the four step names from the hash', () => {
    expect(stepFromHash('#signIn')).toBe('signIn');
    expect(stepFromHash('defaults')).toBe('defaults');
    expect(stepFromHash('#')).toBeNull();
    expect(stepFromHash('#done')).toBeNull();
    expect(stepFromHash('#toString')).toBeNull();
  });

  it('resumes at the first open step with no hash', () => {
    expect(resolveWelcomeView('', fresh)).toBe('notice');
    expect(resolveWelcomeView('', { ...fresh, noticeSeen: true })).toBe('signIn');
    expect(resolveWelcomeView('', ready)).toBe('microphone');
    expect(resolveWelcomeView('', { ...ready, microphoneDecided: true })).toBe('defaults');
  });

  it('shows the finish state once every step is behind the reader', () => {
    expect(resolveWelcomeView('', finished)).toBe('done');
    expect(resolveWelcomeView('#nonsense', finished)).toBe('done');
  });

  it('opens at the step the hash names once capture may start', () => {
    expect(resolveWelcomeView('#microphone', finished)).toBe('microphone');
    expect(resolveWelcomeView('#notice', finished)).toBe('notice');
    expect(resolveWelcomeView('#defaults', ready)).toBe('defaults');
  });

  it('never skips a required step for a hash that points past it', () => {
    expect(resolveWelcomeView('#microphone', fresh)).toBe('notice');
    expect(resolveWelcomeView('#signIn', fresh)).toBe('notice');
    expect(resolveWelcomeView('#defaults', { ...fresh, noticeSeen: true })).toBe('signIn');
  });

  it('allows a hash at or before the missing required step', () => {
    expect(resolveWelcomeView('#notice', { ...fresh, noticeSeen: true })).toBe('notice');
    expect(resolveWelcomeView('#signIn', { ...fresh, noticeSeen: true })).toBe('signIn');
  });

  it('walks forward and back in order', () => {
    expect(nextView('notice')).toBe('signIn');
    expect(nextView('defaults')).toBe('done');
    expect(previousStep('notice')).toBeNull();
    expect(previousStep('defaults')).toBe('microphone');
  });

  it('counts steps from one and the finish state as the last', () => {
    expect(stepNumber('notice')).toBe(1);
    expect(stepNumber('defaults')).toBe(4);
    expect(stepNumber('done')).toBe(4);
  });
});
