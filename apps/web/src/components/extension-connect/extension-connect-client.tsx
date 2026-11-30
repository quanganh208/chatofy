'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ApiClientError } from '@chatofy/api-client';
import type { MessageKey } from '@chatofy/i18n';
import { Button, Spinner } from '@chatofy/ui/react';
import { AuthAlert } from '@/components/auth/auth-alert';
import { createExtensionSignInCode } from '@/clients/extension-sign-in-api-client';
import { ExtensionConnectReauth } from '@/components/extension-connect/extension-connect-reauth';
import { useTranslate } from '@/i18n/provider';
import {
  deliverCodeToExtension,
  isReauthRequired,
  loginReturningTo,
} from '@/lib/extension-sign-in';
import { clearGoogleReauthAccount, peekGoogleReauthAccount } from '@/lib/google-reauth-account';
import type { GoogleRefusal } from '@/lib/google-refusal-redirect';
import { clearPendingExtensionConnect } from '@/lib/pending-extension-connect';
import { signOutOfChatofy } from '@/lib/sign-out';

/**
 * Where the connect page is. `confirm` and `failed` both offer Connect — a failure is
 * worth one more press, since the extension still holds its verifier — while
 * `expired` and `unreachable` can only be fixed from the extension's side.
 */
export type ConnectView =
  'confirm' | 'connecting' | 'reauth' | 'connected' | 'expired' | 'failed' | 'unreachable';

/** Storage is read once per render and never pushes changes to this page. */
const subscribeNever = () => () => {};

/** What a refused Google re-auth says, back on the step it was started from. */
const GOOGLE_REFUSAL_COPY = {
  google: 'web.extensionConnect.reauthGoogleRefused',
  server: 'web.extensionConnect.reauthUnavailable',
} as const satisfies Record<GoogleRefusal, MessageKey>;

/** The sentence a dead end says. Each ends the flow on this page. */
const DEAD_END_COPY = {
  expired: 'web.extensionConnect.expired',
  unreachable: 'web.extensionConnect.extensionUnreachable',
} as const satisfies Record<string, MessageKey>;

/**
 * The confirm step of `/extension/connect`, for a signed-in visitor holding a
 * well-formed challenge (the page checks both before rendering this).
 *
 * Connect is the screen's one filled control. It mints a one-time code through the
 * API and hands it to the extension; the extension redeems it with its verifier and
 * answers how that went. Nothing about the account crosses to the extension but the
 * code.
 *
 * The API approves a code only for a session whose password or Google sign-in is at
 * most ten minutes old; an older one is sent through `reauth`, which signs in again
 * and asks once more. `googleSignIn` is whether this deployment offers Google, the
 * same server-side fact `/login` reads.
 *
 * `reauthError` is set when a Google re-auth was refused and `auth.ts` sent the reader
 * back here instead of to `/login`: the page opens on the step, saying why.
 */
export function ExtensionConnectClient({
  email,
  challenge,
  googleSignIn,
  reauthError,
}: {
  email: string;
  challenge: string;
  googleSignIn: boolean;
  reauthError?: GoogleRefusal;
}) {
  const t = useTranslate();
  const [view, setView] = useState<ConnectView>(reauthError ? 'reauth' : 'confirm');
  // Back from a Google re-auth: Google may have returned a DIFFERENT account, which
  // has replaced the web session. The step saved the account it was confirming; when
  // that differs from who is signed in now, the confirm step says so before anything
  // is minted, so Connect approves the new account knowingly. Null on the server,
  // where sessionStorage does not exist.
  const startedAs = useSyncExternalStore(
    subscribeNever,
    () => peekGoogleReauthAccount(challenge),
    () => null,
  );
  const previousEmail =
    startedAs !== null && startedAs.toLowerCase() !== email.toLowerCase() ? startedAs : null;

  // Signed in and back here: a return the register form kept for a new account has
  // done its job, and must not steer a later sign-in on this device.
  useEffect(() => {
    clearPendingExtensionConnect();
  }, []);

  const connect = async () => {
    // Pressing Connect is the reader acting on the account shown, so the saved one
    // has done its job.
    clearGoogleReauthAccount();
    setView('connecting');
    let code: string;
    try {
      ({ code } = await createExtensionSignInCode(challenge));
    } catch (err) {
      // `authedFetch` has already tried to renew the session. A 401 that survives
      // that means the session is over; signing in again comes straight back here.
      if (err instanceof ApiClientError && err.status === 401) {
        window.location.assign(loginReturningTo(challenge));
        return;
      }
      // Signed in, but not recently enough to approve an extension. The session is
      // fine — this is a 403, which nothing reads as signed out.
      if (isReauthRequired(err)) {
        setView('reauth');
        return;
      }
      setView('failed');
      return;
    }
    const outcome = await deliverCodeToExtension(code);
    setView(outcome);
  };

  if (view === 'connected') {
    return (
      <div className="flex flex-col gap-2" data-extension-connect="connected">
        <h1 className="text-title font-display font-light tracking-tight">
          {t('web.extensionConnect.doneTitle')}
        </h1>
        <p role="status" className="text-muted-foreground text-prose">
          {t('web.extensionConnect.doneBody')}
        </p>
      </div>
    );
  }

  if (view === 'expired' || view === 'unreachable') {
    return (
      <>
        <h1 className="text-title font-display font-light tracking-tight">
          {t('web.extensionConnect.title')}
        </h1>
        <div className="flex flex-col items-start gap-4" data-extension-connect={view}>
          <p role="alert" className="text-prose">
            {t(DEAD_END_COPY[view])}
          </p>
          {view === 'unreachable' ? (
            <Button asChild variant="outline">
              <Link href="/extension">{t('web.extensionConnect.getExtension')}</Link>
            </Button>
          ) : null}
        </div>
      </>
    );
  }

  if (view === 'reauth') {
    return (
      <ExtensionConnectReauth
        email={email}
        challenge={challenge}
        googleSignIn={googleSignIn}
        initialError={reauthError ? t(GOOGLE_REFUSAL_COPY[reauthError]) : undefined}
        onConfirmed={() => void connect()}
      />
    );
  }

  const connecting = view === 'connecting';
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-title font-display font-light tracking-tight">
          {t('web.extensionConnect.title')}
        </h1>
        <p className="text-muted-foreground text-prose">{t('web.extensionConnect.body')}</p>
      </div>
      <div className="flex flex-col gap-4" data-extension-connect={view}>
        <p className="text-prose break-words">{t('web.extensionConnect.signedInAs', { email })}</p>
        {previousEmail !== null ? (
          <p role="status" className="text-prose break-words" data-account-changed>
            {t('web.extensionConnect.accountChanged', { email, previous: previousEmail })}
          </p>
        ) : null}
        <AuthAlert
          id="extension-connect-error"
          message={view === 'failed' ? t('web.extensionConnect.failed') : undefined}
        />
        <Button
          id="extension-connect"
          type="button"
          className="w-full"
          disabled={connecting}
          onClick={() => void connect()}
        >
          {connecting ? <Spinner /> : null}
          {connecting ? t('web.extensionConnect.connecting') : t('web.extensionConnect.connect')}
        </Button>
        <Button
          id="extension-connect-other-account"
          type="button"
          variant="ghost"
          className="w-full"
          disabled={connecting}
          onClick={() => void signOutOfChatofy(loginReturningTo(challenge))}
        >
          {t('web.extensionConnect.otherAccount')}
        </Button>
      </div>
    </>
  );
}
