'use client';

import { LockIcon } from 'lucide-react';
import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { AUTH_LIMITS } from '@chatofy/types';
import { Button, Spinner } from '@chatofy/ui/react';
import { AuthAlert } from '@/components/auth/auth-alert';
import { AuthField } from '@/components/auth/auth-field';
import { GoogleSignInButton } from '@/components/auth/google-button';
import { useTranslate } from '@/i18n/provider';
import { connectReturnPath } from '@/lib/extension-sign-in';
import { saveGoogleReauthAccount } from '@/lib/google-reauth-account';
import { formText } from '@/lib/form-text';

/**
 * The step `/extension/connect` shows when the API answers `REAUTH_REQUIRED`: the
 * session is live, but its last password or Google sign-in is too old to approve a
 * new extension session.
 *
 * Signing in again IS the confirmation, through the same two routes `/login` uses:
 * the password goes through the `credentials` provider for the account already
 * signed in, which writes a fresh session into the cookie, and `onConfirmed` then
 * asks for the code again. Google goes through the OAuth round trip and comes back
 * to this page, where Connect now succeeds. Nothing here decides freshness — the
 * API does, from the new session's own sign-in time.
 *
 * "Confirm and connect" is the screen's one filled control; Google is an outline.
 */
export function ExtensionConnectReauth({
  email,
  challenge,
  googleSignIn,
  initialError,
  onConfirmed,
}: {
  email: string;
  challenge: string;
  googleSignIn: boolean;
  /** Shown on arrival: why a Google re-auth that came back here was refused. */
  initialError?: string;
  onConfirmed: () => void;
}) {
  const t = useTranslate();
  const [error, setError] = useState<string | undefined>(initialError);
  // True only for a failure of the password typed here. A Google refusal shown on
  // arrival is not about this field, so it must not mark it invalid.
  const [passwordRejected, setPasswordRejected] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-title font-display font-light tracking-tight">
          {t('web.extensionConnect.reauthTitle')}
        </h1>
        <p className="text-muted-foreground text-prose">{t('web.extensionConnect.reauthBody')}</p>
      </div>
      <div className="flex flex-col gap-4" data-extension-connect="reauth">
        <p className="text-prose break-words">{t('web.extensionConnect.signedInAs', { email })}</p>
        {/* `method="post"` so a submit that lands before hydration is never a GET
            carrying the password in its query string. */}
        <form
          method="post"
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            // Read from the form rather than state, as the login form does: an
            // autofilled value lives only in the DOM until React attaches.
            const password = formText(new FormData(event.currentTarget), 'password');
            setSubmitting(true);
            setError(undefined);
            setPasswordRejected(false);
            void signIn('credentials', { email, password, redirect: false }).then((result) => {
              if (result?.error) {
                setSubmitting(false);
                setPasswordRejected(true);
                // The login form's split, for the same reason: a fault on the
                // server must not read as a wrong password.
                setError(
                  result.error === 'CallbackRouteError'
                    ? t('web.auth.signInServerFault')
                    : t('web.auth.credentialsRejected'),
                );
                return;
              }
              onConfirmed();
            });
          }}
        >
          {/* The account is fixed: it is the one signed in. Carried for password
              managers, which match a saved password by its username field. */}
          <input
            type="text"
            name="username"
            autoComplete="username"
            value={email}
            readOnly
            hidden
          />
          <AuthField
            id="extension-reauth-password"
            label={t('common.auth.password')}
            icon={LockIcon}
            revealable
            errorId={passwordRejected ? 'extension-reauth-error' : undefined}
            type="password"
            required
            maxLength={AUTH_LIMITS.maxPassword}
            autoComplete="current-password"
            name="password"
          />
          <AuthAlert id="extension-reauth-error" message={error} />
          <Button
            id="extension-reauth-submit"
            type="submit"
            className="w-full"
            disabled={submitting}
          >
            {submitting ? <Spinner /> : null}
            {submitting
              ? t('web.extensionConnect.connecting')
              : t('web.extensionConnect.reauthSubmit')}
          </Button>
        </form>
        {googleSignIn ? (
          <>
            <p className="text-muted-foreground text-hint">
              {t('web.extensionConnect.reauthGoogle')}
            </p>
            {/* `select_account` so the reader sees which Google account they are
                confirming with. A courtesy, not a control: a script can start the
                same round trip without it (see docs, authentication). The account
                is remembered so a different one coming back is pointed out. */}
            <GoogleSignInButton
              id="extension-reauth-google"
              redirectTo={connectReturnPath(challenge)}
              authorizationParams={{ prompt: 'select_account' }}
              beforeSignIn={() => saveGoogleReauthAccount(challenge, email)}
            />
          </>
        ) : null}
      </div>
    </>
  );
}
