/**
 * The account's round photo, or its first initial on the muted ground when there is
 * no photo or it fails to load. The initial is the first letter of the full name as
 * written — never a guess at a given name — or of the email when no name is set.
 */

import { useState } from 'react';
import { Image, View } from 'react-native';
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
  const initial = ((name ?? '').trim() || email).charAt(0).toLocaleUpperCase();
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
        {initial}
      </Text>
    </View>
  );
}
