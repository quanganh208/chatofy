import { Alert, AlertDescription, Button } from '@chatofy/ui/react';
import { t } from '../../src/i18n';
import {
  SignInPrimaryAction,
  SignInSecondaryAction,
  SignInText,
} from '../../src/pages/sign-in-pane';
import type { WebSignIn } from '../../src/pages/use-web-sign-in';
import { markRecordingNoticeSeen } from '../../src/settings';
import { StepLayout } from './step-layout';

/**
 * The recording notice, as the popup's first-run panel said it, word for word:
 * the same keys, so its meaning cannot drift between the two surfaces. It is the
 * only legally meaningful thing in setup — the meeting's audio is sent somewhere —
 * so it has no Skip and no Back, and acknowledging it is the one recorded act.
 */
export function NoticeStep({ onDone }: { onDone: () => void }) {
  const acknowledge = () => {
    void markRecordingNoticeSeen()
      .then(onDone)
      .catch((error: unknown) => console.warn('[chatofy] could not record the notice', error));
  };
  return (
    <StepLayout
      eyebrow={`${t('extension.consent.title')} · ${t('extension.welcome.required')}`}
      title={t('extension.consent.recordsAudio')}
      lead={t('extension.consent.whereAudioGoes')}
      primary={
        <Button id="consent-ok" onClick={acknowledge}>
          {t('extension.consent.acknowledge')}
        </Button>
      }
    >
      <Alert variant="warning">
        <AlertDescription>{t('extension.consent.loudspeaker')}</AlertDescription>
      </Alert>
    </StepLayout>
  );
}

/**
 * An account to translate with. Required: `/ws/translate` refuses a capture
 * without one. The sign-in runs on the web (`SignInPane`), and the page moves on by
 * itself when the worker stores the session; Continue is for a reader who arrives
 * here already signed in. The pane's buttons sit in the step's footer row, where
 * every other step puts its actions.
 */
export function SignInStep({
  signIn,
  onBack,
  onDone,
}: {
  signIn: WebSignIn;
  onBack?: () => void;
  onDone: () => void;
}) {
  return (
    <StepLayout
      eyebrow={t('extension.welcome.required')}
      title={t('extension.welcome.signInTitle')}
      // While the web tab is open, Cancel is the one way out: a Back beside it
      // would be a second exit that looks different and does the same.
      onBack={signIn.pending ? undefined : onBack}
      secondary={signIn.signedIn === false ? <SignInSecondaryAction signIn={signIn} /> : undefined}
      primary={
        signIn.signedIn === true ? (
          <Button id="welcome-continue" onClick={onDone}>
            {t('extension.welcome.continue')}
          </Button>
        ) : signIn.signedIn === false ? (
          <SignInPrimaryAction signIn={signIn} />
        ) : undefined
      }
    >
      {signIn.signedIn === true ? (
        <p role="status" className="text-body text-foreground m-0 font-medium">
          {t('extension.welcome.signedIn')}
        </p>
      ) : null}
      {signIn.signedIn === false ? (
        <div id="sign-in" className="flex flex-col gap-4">
          <SignInText signIn={signIn} />
        </div>
      ) : null}
    </StepLayout>
  );
}
