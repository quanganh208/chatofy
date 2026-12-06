/**
 * Opened by `chatofy://reset-password?token=…`. Mailed links are web links now, so
 * this screen is reached only by a link opened by hand or from an older mail. Sets
 * the new password with that token — one field, its requirement ticked as it is met,
 * as web's form — then hands off to sign-in, which says the password changed. The
 * API signs nobody in. The token is never logged or stored.
 */

import { useState } from 'react';
import { AUTH_LIMITS } from '@chatofy/types';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type MessageKey } from '@chatofy/i18n';
import { authFlowFailure } from '@/auth/auth-error-message';
import { readLinkToken } from '@/auth/deep-link-token';
import { validateNewPassword } from '@/auth/register-form-state';
import { useAuth } from '@/providers/auth-provider';
import { AuthField } from '@/components/auth/auth-field';
import { AuthError } from '@/components/auth/auth-notice';
import { AuthFooter, AuthForm, AuthScreen, AuthSubmit } from '@/components/auth/auth-screen';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';

export default function ResetPasswordScreen() {
  const t = useT();
  const router = useRouter();
  const { resetPassword } = useAuth();
  const { token: rawToken } = useLocalSearchParams<{ token?: string }>();
  const token = readLinkToken(rawToken);

  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  async function submit() {
    if (submitting || !token) return;
    const problem = validateNewPassword(password);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await resetPassword(token, password);
      // Stays busy: the screen is replaced, and the token is already spent.
      router.replace('/sign-in?reset=1');
    } catch (err) {
      setError(authFlowFailure('resetPassword', err));
      setSubmitting(false);
    }
  }

  const body = token ? (
    <AuthForm>
      <AuthField
        label={t('web.auth.newPassword')}
        requirement={{
          text: t('web.auth.passwordRequirement', { min: String(AUTH_LIMITS.minPassword) }),
          minLength: AUTH_LIMITS.minPassword,
        }}
        value={password}
        onChangeText={setPassword}
        maxLength={AUTH_LIMITS.maxPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
      />
      {error ? <AuthError message={t(error)} /> : null}
      <AuthSubmit
        label={t('web.auth.resetPasswordSubmit')}
        busyLabel={t('web.auth.resetting')}
        busy={submitting}
        onPress={() => void submit()}
      />
    </AuthForm>
  ) : (
    <AuthError message={t('web.auth.resetLinkMissingCode')} />
  );

  // Web's page: the same heading, line and way back whether or not the link
  // carried its token; only what sits between them changes.
  return (
    <AuthScreen
      title={t('web.auth.resetPasswordHeading')}
      description={t('web.auth.chooseNewPassword')}
    >
      {body}
      <AuthFooter>
        <Button variant="link" onPress={() => router.replace('/sign-in')}>
          <Text>{t('web.auth.backToSignIn')}</Text>
        </Button>
      </AuthFooter>
    </AuthScreen>
  );
}
