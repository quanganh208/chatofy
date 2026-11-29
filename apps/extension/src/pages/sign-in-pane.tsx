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
      <p className="text-prose text-body m-0">{t('extension.signIn.intro')}</p>

      {signIn.pending ? (
        <div className="flex flex-col items-start gap-3">
          {/* Announced: the page can be open when the state flips, and the change
              of buttons alone says nothing to a screen reader. */}
          <p id="sign-in-waiting" role="status" className="text-body text-foreground font-medium">
            {t('extension.signIn.waiting')}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button id="sign-in-reopen" variant="outline" onClick={signIn.reopen}>
              {t('extension.signIn.reopen')}
            </Button>
            <Button id="sign-in-cancel" variant="ghost" onClick={signIn.cancel}>
              {t('extension.signIn.cancel')}
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button id="sign-in-open-web" onClick={signIn.open}>
            {t('extension.signIn.openWeb')}
          </Button>
        </div>
      )}
    </div>
  );
}
