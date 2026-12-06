/**
 * Email/password sign-in against the API's `POST /auth/login`, laid out as web's
 * `/login`: the heading, a notice for what just happened elsewhere (an address
 * verified, a password reset), Google, the form, then the two ways on.
 *
 * A session — new, or one the visitor already had — leaves at once for where they
 * were headed (`?next=`), else a held invite, else Home. Sign-in is the one accent.
 */

import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { type MessageKey } from '@chatofy/i18n';
import { signInFailure } from '@/auth/auth-error-message';
import { useLeaveWhenSignedIn } from '@/auth/use-leave-when-signed-in';
import { useAuth } from '@/providers/auth-provider';
import { AuthField } from '@/components/auth/auth-field';
import { AuthError, AuthStatus } from '@/components/auth/auth-notice';
import { AuthFooter, AuthForm, AuthScreen, AuthSubmit } from '@/components/auth/auth-screen';
import { GoogleSignInButton } from '@/components/auth/google-sign-in-button';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';

/** What `?verified=1` and `?reset=1` say: an action that finished on another screen. */
function noticeFor(verified: unknown, reset: unknown): MessageKey | null {
  if (verified === '1') return 'web.auth.noticeVerified';
  if (reset === '1') return 'web.auth.noticeReset';
  return null;
}

export default function SignInScreen() {
  const t = useT();
  const router = useRouter();
  const { signIn } = useAuth();
  const { next, verified, reset } = useLocalSearchParams<{
    next?: string;
    verified?: string;
    reset?: string;
  }>();
  const { forInvite } = useLeaveWhenSignedIn(next);
  const notice = noticeFor(verified, reset);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  async function submit() {
    if (submitting) return;
    if (!email.trim() || !password) {
      setError('mobile.auth.missingFields');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      // The new session moves the screen on (`useLeaveWhenSignedIn`).
      await signIn(email.trim(), password);
    } catch (err) {
      setError(signInFailure(err));
      setSubmitting(false);
    }
  }

  const signUpHref = (next ? `/sign-up?next=${encodeURIComponent(next)}` : '/sign-up') as Href;

  return (
    <AuthScreen
      title={t('common.auth.signIn')}
      description={t(forInvite ? 'web.invite.signInPrompt' : 'web.auth.accountRequired')}
    >
      {notice ? <AuthStatus message={t(notice)} /> : null}

      <GoogleSignInButton onError={setError} />

      <AuthForm>
        <AuthField
          label={t('common.auth.email')}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          invalid={error !== null}
        />
        <AuthField
          label={t('common.auth.password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="password"
          textContentType="password"
          invalid={error !== null}
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
        />
        {error ? <AuthError message={t(error)} /> : null}
        <AuthSubmit
          label={t('common.auth.signIn')}
          busyLabel={t('common.auth.signingIn')}
          busy={submitting}
          onPress={() => void submit()}
        />
      </AuthForm>

      <AuthFooter>
        <View className="w-full flex-row flex-wrap items-center justify-between gap-2">
          <Button variant="link" className="px-0" onPress={() => router.push('/forgot-password')}>
            <Text>{t('web.auth.forgotPasswordShort')}</Text>
          </Button>
          <Button variant="link" className="px-0" onPress={() => router.push(signUpHref)}>
            <Text>{t('web.auth.createAccountHeading')}</Text>
          </Button>
        </View>
      </AuthFooter>
    </AuthScreen>
  );
}
