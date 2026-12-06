/**
 * Opened by `chatofy://verify-email?token=…`. Mailed links are web links now, so
 * this screen is reached only by a link opened by hand or from an older mail.
 *
 * Redeems the token on a tap, never on open, as web's page does: a link opened by
 * something other than the reader must spend nothing. A re-followed link is not an
 * error — the API answers it with `ACCOUNT_ALREADY_EXISTS`, and the reader is sent
 * to sign in. A new account goes on to sign-in, which says it is ready, and from
 * there to an invite this phone is holding. The token is never logged or stored.
 */

import { useState } from 'react';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { type MessageKey } from '@chatofy/i18n';
import { authFlowFailure } from '@/auth/auth-error-message';
import { readLinkToken } from '@/auth/deep-link-token';
import { useAuth } from '@/providers/auth-provider';
import { AuthError, AuthStatus } from '@/components/auth/auth-notice';
import { AuthFooter, AuthForm, AuthScreen, AuthSubmit } from '@/components/auth/auth-screen';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { pendingInviteResumePath } from '@/teams/pending-invite';

/** Sign-in after verifying, continuing to a held invite when there is one. */
function signInAfterVerifying(): Href {
  const invite = pendingInviteResumePath();
  return (
    invite ? `/sign-in?verified=1&next=${encodeURIComponent(invite)}` : '/sign-in?verified=1'
  ) as Href;
}

export default function VerifyEmailScreen() {
  const t = useT();
  const router = useRouter();
  const { verifyEmail } = useAuth();
  const { token: rawToken } = useLocalSearchParams<{ token?: string }>();
  const token = readLinkToken(rawToken);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [alreadyExists, setAlreadyExists] = useState(false);

  async function submit() {
    if (submitting || !token) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await verifyEmail(token);
      if (result.code === 'ACCOUNT_ALREADY_EXISTS') {
        setAlreadyExists(true);
        setSubmitting(false);
        return;
      }
      // Stays busy: the screen is replaced, and the token is already spent.
      router.replace(signInAfterVerifying());
    } catch (err) {
      setError(authFlowFailure('verifyEmail', err));
      setSubmitting(false);
    }
  }

  const title = t('web.auth.verifyEmailHeading');

  if (!token) {
    return (
      <AuthScreen title={title}>
        <AuthError message={t('web.auth.verifyLinkMissingCode')} />
      </AuthScreen>
    );
  }

  if (alreadyExists) {
    return (
      <AuthScreen title={title}>
        <AuthStatus message={t('web.auth.accountExists')} />
        <AuthFooter>
          <Button variant="link" onPress={() => router.replace('/sign-in')}>
            <Text>{t('common.auth.signIn')}</Text>
          </Button>
        </AuthFooter>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title={title} description={t('web.auth.verifyEmailBody')}>
      <AuthForm>
        {error ? <AuthError message={t(error)} /> : null}
        <AuthSubmit
          label={t('web.auth.verifyEmailSubmit')}
          busyLabel={t('web.auth.verifying')}
          busy={submitting}
          onPress={() => void submit()}
        />
      </AuthForm>
    </AuthScreen>
  );
}
