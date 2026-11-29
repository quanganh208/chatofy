import { recordingNoticeSeen } from './settings';
import { loadAccessToken } from './token-storage';
import { openExtensionPage, WELCOME_PAGE } from './extension-page-tab';

/**
 * How far the first-run setup on the welcome page has got.
 *
 * Two steps are REQUIRED before anything can be captured: the recording notice has
 * been read, and there is an account to translate with. The other two are offers —
 * the microphone (only needed to translate what the reader says) and the default
 * languages and voice (which have defaults already) — so skipping them never
 * blocks Start, and a reader who upgraded from a build without this page is not
 * sent back through it.
 *
 * The welcome page writes the two optional marks; the notice and the token are the
 * existing records (`settings.ts`, `token-storage.ts`), read rather than copied, so
 * there is exactly one place each fact lives.
 */

export type SetupStep = 'notice' | 'signIn' | 'microphone' | 'defaults';

/** The steps that block Start; the others are offers. */
export type RequiredSetupStep = Extract<SetupStep, 'notice' | 'signIn'>;

/** In the order the welcome page walks them. */
export const SETUP_STEPS: readonly SetupStep[] = ['notice', 'signIn', 'microphone', 'defaults'];

export interface SetupProgress {
  noticeSeen: boolean;
  signedIn: boolean;
  /** Allowed, or deliberately skipped. Either way the step is behind the reader. */
  microphoneDecided: boolean;
  defaultsChosen: boolean;
}

const OPTIONAL_KEY = 'chatofy.setupOptionalSteps';
type OptionalStep = Extract<SetupStep, 'microphone' | 'defaults'>;

/** Whether capture may start: both required steps are done. */
export function canStart(progress: SetupProgress): boolean {
  return progress.noticeSeen && progress.signedIn;
}

/** The first REQUIRED step still missing, or null once capture may start. */
export function missingRequiredStep(progress: SetupProgress): RequiredSetupStep | null {
  if (!progress.noticeSeen) return 'notice';
  if (!progress.signedIn) return 'signIn';
  return null;
}

/** The first step of any kind still open: where the welcome page resumes. */
export function firstOpenStep(progress: SetupProgress): SetupStep | null {
  const done: Record<SetupStep, boolean> = {
    notice: progress.noticeSeen,
    signIn: progress.signedIn,
    microphone: progress.microphoneDecided,
    defaults: progress.defaultsChosen,
  };
  return SETUP_STEPS.find((step) => !done[step]) ?? null;
}

async function optionalSteps(): Promise<OptionalStep[]> {
  const stored = await chrome.storage.local.get(OPTIONAL_KEY);
  const value: unknown = stored[OPTIONAL_KEY];
  return Array.isArray(value)
    ? value.filter((step): step is OptionalStep => step === 'microphone' || step === 'defaults')
    : [];
}

export async function loadSetupProgress(): Promise<SetupProgress> {
  const [noticeSeen, token, optional] = await Promise.all([
    recordingNoticeSeen(),
    loadAccessToken(),
    optionalSteps(),
  ]);
  return {
    noticeSeen,
    signedIn: typeof token === 'string' && token.length > 0,
    microphoneDecided: optional.includes('microphone'),
    defaultsChosen: optional.includes('defaults'),
  };
}

/** Records an optional step as behind the reader (done or skipped). */
export async function markOptionalStep(step: OptionalStep): Promise<void> {
  const current = await optionalSteps();
  if (current.includes(step)) return;
  await chrome.storage.local.set({ [OPTIONAL_KEY]: [...current, step] });
}

/**
 * Calls `listener` whenever any record this reads may have changed. The caller
 * re-reads with `loadSetupProgress`; the change events alone do not carry every
 * field. Returns the unsubscribe.
 */
export function onSetupProgressChanged(listener: () => void): () => void {
  const onChanged = (_changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local') listener();
  };
  chrome.storage.onChanged.addListener(onChanged);
  return () => chrome.storage.onChanged.removeListener(onChanged);
}

/** Opens (or focuses) the welcome page at `step`, or at its start. */
export function openWelcome(step?: SetupStep): Promise<void> {
  return openExtensionPage(WELCOME_PAGE, step);
}
