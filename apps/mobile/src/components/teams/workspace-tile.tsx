/**
 * The square that stands for a team where one is named — web's `WorkspaceTile`: the
 * first letter of the team's name on the muted ground, never the accent, since a
 * tile is a readout of where you are, not an action.
 *
 * `Array.from` keeps a Vietnamese precomposed letter whole; `toLocaleUpperCase`
 * keeps "đ" as "Đ".
 */

import { View } from 'react-native';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

const SIZE = {
  md: 'h-10 w-10',
  lg: 'h-12 w-12',
} as const;

export function WorkspaceTile({ name, size = 'md' }: { name: string; size?: keyof typeof SIZE }) {
  const letter = (Array.from(name.trim())[0] ?? '?').toLocaleUpperCase();
  return (
    <View
      aria-hidden
      className={cn('shrink-0 items-center justify-center rounded-md bg-muted', SIZE[size])}
    >
      <Text className={cn('font-semibold', size === 'lg' ? 'text-lg' : 'text-base')}>{letter}</Text>
    </View>
  );
}
