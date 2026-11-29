import { Button } from '@chatofy/ui/react';
import { t } from '../i18n';
import type { WebSignIn } from './use-web-sign-in';

/**
 * Sign in, so a capture has an identity to open its socket with.
 *
 * `/ws/translate` refuses an unauthenticated upgrade, so without a token there is
 * nothing this extension can do. The sign-in itself happens on the web app
 * (`src/web-sign-in.ts`): this pane only opens it, and then waits — the worker
 * stores the session, and the page this pane stands on follows it
 * (`use-web-sign-in.ts`) and moves on by itself.
 *
 * One filled control per state. Before the tab is opened that is the way in;
 * while it is open the remaining job is on the web page, so the pane holds no
 * accent — opening the tab again and cancelling are recoveries, not the action.
 * The ids are the ones the popup's pane carried, which the e2e harness knows.
 */
export function SignInPane({ signIn }: { signIn: WebSignIn }) {
  return (
    <div id="sign-in" className="flex flex-col gap-4">
      <SignInText signIn={signIn} />
      <div className="flex flex-wrap items-start gap-2">
        <SignInActions signIn={signIn} />
      </div>
    </div>
  );
}

/** The pane's words: what signing in is for, and, while the web tab is open, where to finish. */
export function SignInText({ signIn }: { signIn: WebSignIn }) {
  return (
    <>
      <p className="text-prose text-body m-0">{t('extension.signIn.intro')}</p>
      {/* Announced: the page can be open when the state flips, and the change
          of buttons alone says nothing to a screen reader. */}
      {signIn.pending ? (
        <p id="sign-in-waiting" role="status" className="text-body text-foreground m-0 font-medium">
          {t('extension.signIn.waiting')}
        </p>
      ) : null}
    </>
  );
}

/**
 * The pane's buttons, apart from its words so the welcome page can put them in
 * its footer row. Waiting, they are the two recoveries — Cancel the secondary,
 * opening the tab again the primary, and neither filled; otherwise the way in.
 */
export function SignInActions({ signIn }: { signIn: WebSignIn }) {
  return (
    <>
      <SignInSecondaryAction signIn={signIn} />
      <SignInPrimaryAction signIn={signIn} />
    </>
  );
}

export function SignInSecondaryAction({ signIn }: { signIn: WebSignIn }) {
  return signIn.pending ? (
    <Button id="sign-in-cancel" variant="ghost" onClick={signIn.cancel}>
      {t('extension.signIn.cancel')}
    </Button>
  ) : null;
}

export function SignInPrimaryAction({ signIn }: { signIn: WebSignIn }) {
  return signIn.pending ? (
    <Button id="sign-in-reopen" variant="outline" onClick={signIn.reopen}>
      {t('extension.signIn.reopen')}
    </Button>
  ) : (
    <Button id="sign-in-open-web" onClick={signIn.open}>
      {t('extension.signIn.openWeb')}
    </Button>
  );
}
