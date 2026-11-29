import { Button } from '@chatofy/ui/react';
import { t } from '../../src/i18n';
import type { usePopup } from './use-popup';

type Popup = ReturnType<typeof usePopup>;

/**
 * Sign in, so a capture has an identity to open its socket with.
 *
 * `/ws/translate` refuses an unauthenticated upgrade, so without a token there
 * is nothing this extension can do. The sign-in itself happens on the web app
 * (`src/web-sign-in.ts`): this pane only opens it, and then waits.
 *
 * It replaces the settings and the Start button rather than sitting above them:
 * every one of those is a choice about a capture that cannot begin yet, and
 * offering Start here would produce a failure the user can do nothing about
 * except come back to this pane.
 *
 * One filled control per state. Before the tab is opened that is the way in;
 * while it is open the remaining job is on the web page, so the pane holds no
 * accent — opening the tab again and cancelling are recoveries, not the action.
 */
export function SignInPane({ popup, hidden }: { popup: Popup; hidden: boolean }) {
  const pending = popup.webSignInPending;

  return (
    <main
      id="sign-in"
      hidden={hidden}
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-3 pb-4"
    >
      <div className="flex flex-col gap-1">
        <strong className="text-body font-semibold tracking-tight">
          {t('common.auth.signIn')}
        </strong>
        <p className="text-muted-foreground text-hint">{t('extension.signIn.intro')}</p>
      </div>

      {pending ? (
        <div className="flex flex-col gap-2">
          {/* Announced: the popup can be open when the state flips, and the
              change of buttons alone says nothing to a screen reader. */}
          <p id="sign-in-waiting" role="status" className="text-hint text-foreground font-medium">
            {t('extension.signIn.waiting')}
          </p>
          <Button
            id="sign-in-reopen"
            variant="outline"
            className="w-full"
            onClick={popup.actions.reopenWebSignIn}
          >
            {t('extension.signIn.reopen')}
          </Button>
          <Button
            id="sign-in-cancel"
            variant="ghost"
            className="w-full"
            onClick={popup.actions.cancelWebSignIn}
          >
            {t('extension.signIn.cancel')}
          </Button>
        </div>
      ) : (
        <Button id="sign-in-open-web" className="w-full" onClick={popup.actions.openWebSignIn}>
          {t('extension.signIn.openWeb')}
        </Button>
      )}
    </main>
  );
}
