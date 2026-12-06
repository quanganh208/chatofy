/**
 * The account's round photo, or its two initials on the muted ground when there is
 * no photo or it fails to load — web's two-letter rule (`account/account-initials.ts`).
 */

import { useState } from 'react';
import { Image, View } from 'react-native';
import { accountInitials } from '@/account/account-initials';
import { Text } from '@/components/ui/text';

interface AccountAvatarProps {
  name: string | null;
  email: string;
  avatarUrl: string | null;
  size?: number;
}

export function AccountAvatar({ name, email, avatarUrl, size = 48 }: AccountAvatarProps) {
  // Remembers which URL failed, so a new photo gets its own chance to load.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const initials = accountInitials(name, email);
  const box = { width: size, height: size, borderRadius: size / 2 };

  if (avatarUrl && failedUrl !== avatarUrl) {
    return (
      <Image
        source={{ uri: avatarUrl }}
        style={box}
        onError={() => setFailedUrl(avatarUrl)}
        accessibilityIgnoresInvertColors
        accessible={false}
      />
    );
  }
  return (
    <View style={box} className="items-center justify-center border border-border bg-muted">
      <Text className={size >= 64 ? 'text-lg font-semibold' : 'text-md font-semibold'}>
        {initials}
      </Text>
    </View>
  );
}
