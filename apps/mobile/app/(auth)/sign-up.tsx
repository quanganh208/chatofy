/**
 * Registration, with web's `/register` fields in its order: name, email, one
 * password with its requirement ticked as it is met. The API creates no account
 * here: it mails a verification link in the interface language, and the account
 * exists once the link is followed (a web link, opened in the browser). So a
 * successful submit shows a "check your email" notice and a way back to sign-in,
 * and never a session.
 */

import { useState } from 'react';
import { AUTH_LIMITS } from '@chatofy/types';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { type MessageKey } from '@chatofy/i18n';
import { authFlowFailure } from '@/auth/auth-error-message';
import { validateRegistration } from '@/auth/register-form-state';
import { useLeaveWhenSignedIn } from '@/auth/use-leave-when-signed-in';
import { useAuth } from '@/providers/auth-provider';
import { AuthField } from '@/components/auth/auth-field';
import { AuthNextStep } from '@/components/auth/auth-next-step';
import { AuthError, AuthStatus } from '@/components/auth/auth-notice';
import { AuthFooter, AuthForm, AuthScreen, AuthSubmit } from '@/components/auth/auth-screen';
import { GoogleSignInButton } from '@/components/auth/google-sign-in-button';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useLocale, useT } from '@/i18n/locale-provider';

export default function SignUpScreen() {
  const t = useT();
  const router = useRouter();
  const { locale } = useLocale();
  // Kept from sign-in, so an invite opened while signed out survives creating an account.
  const { next } = useLocalSearchParams<{ next?: string }>();
  useLeaveWhenSignedIn(next);
  const signInHref = (next ? `/sign-in?next=${encodeURIComponent(next)}` : '/sign-in') as Href;
  const { signUp } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [sent, setSent] = useState(false);

  async function submit() {
    if (submitting) return;
    const problem = validateRegistration({ name, email, password });
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await signUp(email.trim(), password, name.trim(), locale);
      setSent(true);
    } catch (err) {
      setError(authFlowFailure('signUp', err));
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <AuthScreen
        title={t('web.auth.createAccountHeading')}
        description={t('web.auth.accountRequired')}
      >
        <AuthForm>
          <AuthStatus message={t('web.auth.checkYourEmail')} />
          <AuthNextStep
            label={t('web.auth.backToSignIn')}
            onPress={() => router.replace(signInHref)}
          />
        </AuthForm>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title={t('web.auth.createAccountHeading')}
      description={t('web.auth.accountRequired')}
    >
      <GoogleSignInButton onError={setError} />

      <AuthForm>
        <AuthField
          label={t('web.auth.name')}
          value={name}
          onChangeText={setName}
          maxLength={AUTH_LIMITS.maxName}
          autoComplete="name"
          textContentType="name"
        />
        <AuthField
          label={t('common.auth.email')}
          value={email}
          onChangeText={setEmail}
          maxLength={AUTH_LIMITS.maxEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
        />
        <AuthField
          label={t('common.auth.password')}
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
          label={t('web.auth.createAccount')}
          busyLabel={t('web.auth.creatingAccount')}
          busy={submitting}
          onPress={() => void submit()}
        />
      </AuthForm>

      <AuthFooter>
        <View className="flex-row flex-wrap items-center justify-center">
          <Text variant="muted">{t('web.auth.haveAccountPrompt')}</Text>
          <Button variant="link" className="px-2" onPress={() => router.replace(signInHref)}>
            <Text>{t('common.auth.signIn')}</Text>
          </Button>
        </View>
      </AuthFooter>
    </AuthScreen>
  );
}
