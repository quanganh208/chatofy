/**
 * Change photo — web's `ChangePhotoDialog`, as a sheet: what the photo is for, the
 * photo large, then Remove (when there is one) and Choose an image, the sheet's one
 * action. The photo is chosen from the phone's library, cropped square and made
 * small here, then sent.
 *
 * Every refusal stays in the sheet, and pressing again is the retry. Four failures
 * keep four messages, because each needs a different next step. A success closes
 * the sheet and the page says what changed.
 */

import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@chatofy/api-client';
import type { MessageKey } from '@chatofy/i18n';
import type { User } from '@chatofy/types';
import { pickAvatar } from '@/account/pick-avatar';
import { deleteAvatar, uploadAvatar } from '@/clients/api-client';
import { Text } from '@/components/ui/text';
import { meQueryKey, useT } from '@/i18n/locale-provider';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { GhostButton } from '@/ui/components/ghost-button';
import { InlineNotice } from '@/ui/components/inline-notice';
import { PrimaryButton } from '@/ui/components/primary-button';
import { AccountAvatar } from './account-avatar';

export type PhotoChange = 'updated' | 'removed';

/** Which message an API refusal earns — web's `messageFor`. */
function refusalKey(err: unknown): MessageKey {
  if (err instanceof ApiClientError) {
    if (err.status === 409) return 'web.account.avatarUnavailable';
    if (err.status === 400) return 'web.account.avatarTooLarge';
  }
  return 'web.account.avatarFailed';
}

const PICK_FAILURE = {
  unavailable: 'mobile.settings.photoUnavailable',
  notAnImage: 'web.account.avatarNotAnImage',
  failed: 'web.account.avatarFailed',
} as const satisfies Record<string, MessageKey>;

interface ChangePhotoSheetProps {
  visible: boolean;
  user: User;
  onClose: () => void;
  onChanged: (change: PhotoChange) => void;
}

export function ChangePhotoSheet({ visible, user, onClose, onChanged }: ChangePhotoSheetProps) {
  const t = useT();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  const run = async (kind: PhotoChange, work: () => Promise<User | null>) => {
    setBusy(true);
    setError(null);
    try {
      const next = await work();
      if (!next) return;
      queryClient.setQueryData(meQueryKey, next);
      onChanged(kind);
    } catch (err) {
      setError(err instanceof PickError ? err.key : refusalKey(err));
    } finally {
      setBusy(false);
    }
  };

  const choose = () =>
    void run('updated', async () => {
      const picked = await pickAvatar();
      if (picked.kind === 'cancelled') return null;
      if (picked.kind !== 'picked') throw new PickError(PICK_FAILURE[picked.kind]);
      return uploadAvatar({ image: picked.image });
    });

  const close = () => {
    if (busy) return;
    setError(null);
    onClose();
  };

  return (
    <BottomSheet
      visible={visible}
      title={t('web.account.avatarChange')}
      closeLabel={t('web.chrome.close')}
      onClose={close}
    >
      <Text className="text-base text-prose">{t('mobile.settings.avatarHint')}</Text>
      <View className="items-center gap-4 py-4">
        <AccountAvatar name={user.name} email={user.email} avatarUrl={user.avatarUrl} size={96} />
        {error ? <InlineNotice tone="error" message={t(error)} /> : null}
      </View>
      <View className="gap-2">
        <PrimaryButton label={t('web.settings.photoChoose')} busy={busy} onPress={choose} />
        {user.avatarUrl ? (
          <GhostButton
            variant="link"
            label={t('web.account.avatarRemove')}
            disabled={busy}
            onPress={() => void run('removed', deleteAvatar)}
          />
        ) : null}
      </View>
    </BottomSheet>
  );
}

class PickError extends Error {
  constructor(readonly key: MessageKey) {
    super(key);
  }
}
