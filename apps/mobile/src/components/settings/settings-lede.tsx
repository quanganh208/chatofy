/**
 * The line under a settings page's title saying what the page holds — web's pane
 * description under each tab's heading. The page's name is the stack bar's title,
 * so this is the first thing in the page's body.
 */

import { Text } from '@/components/ui/text';

export function SettingsLede({ text }: { text: string }) {
  return <Text className="px-1 text-base text-prose">{text}</Text>;
}
