/**
 * A state that holds while it is true — readiness, a paused microphone, a load that
 * failed — said in the page rather than in a toast (design guidelines, the shape
 * table under "The app frame").
 *
 * A hairline region with a leading icon. An error is drawn in the `live` colour and
 * announced as an alert; information stays in the text colours.
 */

import { View } from 'react-native';
import { CircleAlert, Info } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

interface InlineNoticeProps {
  message: string;
  tone?: 'error' | 'info';
}

export function InlineNotice({ message, tone = 'info' }: InlineNoticeProps) {
  const isError = tone === 'error';
  return (
    <View
      accessibilityRole={isError ? 'alert' : undefined}
      className={cn(
        'flex-row items-start gap-2 rounded-md border px-4 py-2',
        isError ? 'border-live bg-live-subtle' : 'border-border bg-card',
      )}
    >
      <Icon
        as={isError ? CircleAlert : Info}
        size={16}
        className={cn('mt-1', isError ? 'text-live' : 'text-muted-foreground')}
      />
      <Text className={cn('flex-1 text-sm leading-5', isError ? 'text-live' : 'text-foreground')}>
        {message}
      </Text>
    </View>
  );
}
