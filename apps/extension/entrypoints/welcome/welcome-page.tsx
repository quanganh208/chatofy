import { useCallback, useEffect, useRef, useState } from 'react';
import { Progress } from '@chatofy/ui/react';
import { t } from '../../src/i18n';
import { PageFrame } from '../../src/pages/page-frame';
import { useAccountSettings } from '../../src/pages/use-account-settings';
import { useWebSignIn } from '../../src/pages/use-web-sign-in';
import {
  nextView,
  previousStep,
  resolveWelcomeView,
  stepNumber,
  type WelcomeView,
} from '../../src/pages/welcome-step';
import {
  SETUP_STEPS,
  loadSetupProgress,
  missingRequiredStep,
  onSetupProgressChanged,
  type SetupProgress,
  type SetupStep,
} from '../../src/setup-progress';
import { DefaultsStep, DoneView, MicrophoneStep } from './welcome-optional-steps';
import { NoticeStep, SignInStep } from './welcome-required-steps';

/**
 * The welcome page: first-run setup in four steps, opened once when the extension
 * is installed and again by the popup at any step still open.
 *
 * Two steps are required — the recording notice and an account — and the page
 * offers no way past either until it is done (`welcome-step.ts` holds the same rule
 * for a `#hash` that points past them). The other two are offers the reader may
 * skip. Progress is the shared record in `src/setup-progress.ts`, which the popup
 * reads to decide whether Start is allowed, so finishing a step here is what
 * unlocks it there.
 *
 * The page follows that record while it is open: a sign-in finished on the web tab
 * moves it on by itself, and a sign-out elsewhere sends it back to the step that is
 * now missing.
 */
export function WelcomePage() {
  const signIn = useWebSignIn();
  const account = useAccountSettings(signIn.signedIn);
  const [progress, setProgress] = useState<SetupProgress>();
  const [view, setView] = useState<WelcomeView>();
  const progressRef = useRef<SetupProgress>(undefined);

  const go = useCallback((next: WelcomeView) => {
    setView(next);
    history.replaceState(null, '', next === 'done' ? location.pathname : `#${next}`);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    let current = true;
    const read = () =>
      loadSetupProgress()
        .then((loaded) => {
          if (!current) return;
          progressRef.current = loaded;
          setProgress(loaded);
          setView((shown) => shown ?? resolveWelcomeView(location.hash, loaded));
        })
        .catch((error: unknown) => console.warn('[chatofy] could not read setup', error));
    void read();
    const stop = onSetupProgressChanged(() => void read());
    // The popup reopens this tab at a step by changing its hash.
    const onHash = () => {
      if (progressRef.current) setView(resolveWelcomeView(location.hash, progressRef.current));
    };
    window.addEventListener('hashchange', onHash);
    return () => {
      current = false;
      stop();
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  // A required step that came undone while a later one was showing: go back to it.
  //
  // The account is read from the sign-in hook once it has answered, not from the
  // stored record alone: the two hear about a new session through separate storage
  // events, and judging by a record that has not been re-read yet sent the page
  // straight back to the sign-in step it had just left. The hook also knows when
  // the API refused a stored token, which the record cannot.
  useEffect(() => {
    if (!progress || !view) return;
    const missing = missingRequiredStep({
      ...progress,
      signedIn: signIn.signedIn ?? progress.signedIn,
    });
    if (missing && (view === 'done' || SETUP_STEPS.indexOf(view) > SETUP_STEPS.indexOf(missing))) {
      go(missing);
    }
  }, [progress, signIn.signedIn, view, go]);

  // The web sign-in finished while the sign-in step was showing: move on.
  const wasSignedIn = useRef(signIn.signedIn);
  useEffect(() => {
    const before = wasSignedIn.current;
    wasSignedIn.current = signIn.signedIn;
    if (before === false && signIn.signedIn === true && view === 'signIn') go(nextView('signIn'));
  }, [signIn.signedIn, view, go]);

  const back = (step: SetupStep) => {
    const previous = previousStep(step);
    return previous ? () => go(previous) : undefined;
  };

  const number = view ? stepNumber(view) : 1;
  const total = SETUP_STEPS.length;

  return (
    <PageFrame
      pageName={t('extension.page.welcome')}
      aside={
        view && view !== 'done'
          ? t('extension.welcome.stepCount', { step: number, total })
          : undefined
      }
    >
      {/* Completed steps only: the step on screen is not done yet, so step 1
          starts empty and the bar fills only when Finish is behind the reader.
          The track is the hairline, a readout rather than a control's edge. */}
      <Progress
        value={view === 'done' ? 100 : ((number - 1) / total) * 100}
        aria-label={t('extension.welcome.progress')}
        className="bg-border mb-8 h-1"
      />
      {view === 'notice' ? <NoticeStep onDone={() => go(nextView('notice'))} /> : null}
      {view === 'signIn' ? (
        <SignInStep signIn={signIn} onBack={back('signIn')} onDone={() => go(nextView('signIn'))} />
      ) : null}
      {view === 'microphone' ? (
        <MicrophoneStep onBack={back('microphone')} onDone={() => go(nextView('microphone'))} />
      ) : null}
      {view === 'defaults' ? (
        <DefaultsStep
          account={account}
          onBack={back('defaults')}
          onDone={() => go(nextView('defaults'))}
        />
      ) : null}
      {view === 'done' ? <DoneView /> : null}
    </PageFrame>
  );
}
