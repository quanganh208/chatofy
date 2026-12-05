/**
 * Translate's shape before the account's settings arrive, as web's skeleton holds its
 * page: the mode, the language pair, the transcript region and the dock as quiet
 * blocks. Drawing the real controls first would show the defaults and then jump to
 * the reader's own pair, voice and layout a moment later.
 */

import { View } from 'react-native';

export function TranslateSkeleton() {
  return (
    // Hidden from a screen reader, as web's is: placeholders name nothing.
    <View className="flex-1 gap-4" aria-hidden importantForAccessibility="no-hide-descendants">
      <View className="h-12 rounded-md bg-muted" />
      <View className="h-14 rounded-md bg-muted" />
      <View className="flex-1 rounded-md bg-muted" />
      <View className="h-6 w-1/3 rounded-md bg-muted" />
      <View className="items-center pb-2">
        <View className="h-20 w-20 rounded-full bg-muted" />
      </View>
    </View>
  );
}
