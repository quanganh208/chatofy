/**
 * What a screen draws while the one thing it shows is loading, or after that load
 * failed: a spinner, or the refusal with Try again. On the page ground, no accent —
 * the screen's own action is not on screen yet.
 */

import { ActivityIndicator, View } from 'react-native';
import { GhostButton } from './ghost-button';
import { InlineNotice } from './inline-notice';

interface LoadStateProps {
  failed: boolean;
  /** Shown when `failed`. */
  message: string;
  retryLabel: string;
  onRetry: () => void;
}

export function LoadState({ failed, message, retryLabel, onRetry }: LoadStateProps) {
  return (
    <View className="flex-1 justify-center gap-4 bg-background px-6">
      {failed ? (
        <>
          <InlineNotice tone="error" message={message} />
          <GhostButton label={retryLabel} onPress={onRetry} />
        </>
      ) : (
        <ActivityIndicator className="text-muted-foreground" />
      )}
    </View>
  );
}
