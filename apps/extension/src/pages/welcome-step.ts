import {
  SETUP_STEPS,
  firstOpenStep,
  missingRequiredStep,
  type SetupProgress,
  type SetupStep,
} from '../setup-progress';

/**
 * Which step the welcome page shows, from the address it was opened at and how
 * far setup has got.
 *
 * The popup opens the page at a step (`welcome.html#microphone`) to finish one it
 * knows is open; with no hash the page resumes where the reader left off. The
 * required steps hold either way: a hash pointing past an unread notice or a
 * missing account lands on that step instead, because the page must never present
 * a later step as reachable while capture still cannot start.
 *
 * `done` is the finish state: every step is behind the reader and nothing was
 * asked for by name.
 */

export type WelcomeView = SetupStep | 'done';

/** The step a `#hash` names, or null for anything else. */
export function stepFromHash(hash: string): SetupStep | null {
  const name = hash.replace(/^#/, '');
  return (SETUP_STEPS as readonly string[]).includes(name) ? (name as SetupStep) : null;
}

export function resolveWelcomeView(hash: string, progress: SetupProgress): WelcomeView {
  const asked = stepFromHash(hash);
  const required = missingRequiredStep(progress);
  if (asked) {
    if (required && SETUP_STEPS.indexOf(asked) > SETUP_STEPS.indexOf(required)) return required;
    return asked;
  }
  return firstOpenStep(progress) ?? 'done';
}

/** Where Continue goes from `step`: the next step, or the finish state after the last. */
export function nextView(step: SetupStep): WelcomeView {
  return SETUP_STEPS[SETUP_STEPS.indexOf(step) + 1] ?? 'done';
}

/** Where Back goes from `step`, or null on the first. */
export function previousStep(step: SetupStep): SetupStep | null {
  return SETUP_STEPS[SETUP_STEPS.indexOf(step) - 1] ?? null;
}

/** 1-based position for "Step n of 4" and the progress bar. The finish state is past the end. */
export function stepNumber(view: WelcomeView): number {
  return view === 'done' ? SETUP_STEPS.length : SETUP_STEPS.indexOf(view) + 1;
}
