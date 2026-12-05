/**
 * Asks for a password-reset link. The API answers the same for an address with
 * no account, so the notice is neutral: it never says whether the address exists.
 * The mailed link is a web link: the new password is set in the browser, and the
 * reader signs in here afterwards. The interface language goes with the request, so
 * the mail to an address with no account is in the reader's language too.
 */

import { useState } from 'react';
import { useRouter } from 'expo-router';
import { type MessageKey } from '@chatofy/i18n';
import { authFlowFailure } from '@/auth/auth-error-message';
import { useAuth } from '@/providers/auth-provider';
import { AuthField } from '@/components/auth/auth-field';
import { AuthNextStep } from '@/components/auth/auth-next-step';
import { AuthError, AuthStatus } from '@/components/auth/auth-notice';
import { AuthFooter, AuthForm, AuthScreen, AuthSubmit } from '@/components/auth/auth-screen';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useLocale, useT } from '@/i18n/locale-provider';

export default function ForgotPasswordScreen() {
  const t = useT();
  const router = useRouter();
  // Opened from Account (signed in), Back returns there, as the browser's would on
  // web; sign-in would only send a session on to Home. From sign-in it is a replace.
  const back = () => (router.canGoBack() ? router.back() : router.replace('/sign-in'));
  const { forgotPassword } = useAuth();
  const { locale } = useLocale();

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [sent, setSent] = useState(false);

  async function submit() {
    if (submitting) return;
    if (!email.trim()) {
      setError('mobile.auth.fillAllFields');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await forgotPassword(email.trim(), locale);
      setSent(true);
    } catch (err) {
      setError(authFlowFailure('forgotPassword', err));
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <AuthScreen title={t('web.auth.forgotPasswordLink')}>
        <AuthForm>
          <AuthStatus message={t('web.auth.resetLinkSent')} />
          <AuthNextStep label={t('web.auth.backToSignIn')} onPress={back} />
        </AuthForm>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title={t('web.auth.forgotPasswordLink')}
      description={t('web.auth.forgotPasswordBody')}
    >
      <AuthForm>
        <AuthField
          label={t('common.auth.email')}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
        />
        {error ? <AuthError message={t(error)} /> : null}
        <AuthSubmit
          label={t('web.auth.sendResetLink')}
          busyLabel={t('web.auth.sending')}
          busy={submitting}
          onPress={() => void submit()}
        />
      </AuthForm>

      <AuthFooter>
        <Button variant="link" onPress={back}>
          <Text>{t('web.auth.backToSignIn')}</Text>
        </Button>
      </AuthFooter>
    </AuthScreen>
  );
}
