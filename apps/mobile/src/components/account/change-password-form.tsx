/**
 * Change password: the current one, the new one, and the new one again. The
 * confirmation is checked here and never sent — it guards against a typo the reader
 * could not see. On success the API revokes every other session and hands this phone
 * a fresh one, which the auth client adopts, so the reader stays signed in.
 *
 * Each refusal says what to do next, as web's form does: a wrong current password is
 * 403 and must never read as "your session expired" (401). A reader who has forgotten
 * the current one is offered the reset link, as web's form offers it.
 */

import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import type { MessageKey } from '@chatofy/i18n';
import { AUTH_LIMITS } from '@chatofy/types';
import { AuthRequestError } from '@/clients/http-auth-client';
import { useT } from '@/i18n/locale-provider';
import { useAuth } from '@/providers/auth-provider';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';
import { TextField } from '@/ui/components/text-field';

const FAILURE: Record<number, MessageKey> = {
  400: 'web.account.changePasswordInvalid',
  401: 'web.account.changePasswordSessionExpired',
  403: 'web.account.currentPasswordWrong',
  409: 'web.account.noPasswordYet',
  429: 'web.account.changePasswordThrottled',
};

export function failureKey(err: unknown): MessageKey {
  return (
    (err instanceof AuthRequestError && FAILURE[err.status]) || 'web.account.changePasswordFailed'
  );
}

export function ChangePasswordForm({
  onDone,
  onCancel,
}: {
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const { changePassword } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);

  const ready =
    current.length > 0 &&
    next.length >= AUTH_LIMITS.minPassword &&
    next.length <= AUTH_LIMITS.maxPassword &&
    confirm.length > 0;

  const submit = () => {
    if (next !== confirm) {
      setError('web.account.passwordsDoNotMatch');
      return;
    }
    setBusy(true);
    setError(null);
    changePassword(current, next).then(
      () => {
        setBusy(false);
        onDone();
      },
      (err: unknown) => {
        setBusy(false);
        setError(failureKey(err));
      },
    );
  };

  return (
    <View className="gap-4">
      <TextField
        label={t('web.account.currentPassword')}
        value={current}
        onChangeText={setCurrent}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        autoFocus
      />
      <TextField
        label={t('web.auth.newPassword')}
        value={next}
        onChangeText={setNext}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        maxLength={AUTH_LIMITS.maxPassword}
      />
      <TextField
        label={t('web.account.confirmNewPassword')}
        value={confirm}
        onChangeText={setConfirm}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        maxLength={AUTH_LIMITS.maxPassword}
        returnKeyType="done"
        onSubmitEditing={() => ready && !busy && submit()}
      />
      {error ? <InlineNotice tone="error" message={t(error)} /> : null}
      <PrimaryButton
        label={busy ? t('web.account.changingPassword') : t('web.account.changePasswordSubmit')}
        busy={busy}
        disabled={!ready}
        onPress={submit}
      />
      <GhostButton
        label={t('web.account.changePasswordCancel')}
        onPress={onCancel}
        disabled={busy}
      />
      <GhostButton
        variant="link"
        label={t('web.auth.forgotPasswordLink')}
        onPress={() => router.push('/forgot-password')}
        disabled={busy}
      />
    </View>
  );
}
