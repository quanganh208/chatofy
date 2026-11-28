// Home's greeting, decided apart from the clock so it is checkable.

import type { MessageKey } from '@chatofy/i18n';

/**
 * Morning until noon, afternoon until six, evening after that and through the small
 * hours — the boundaries the three locales' everyday greetings share.
 */
export function greetingKey(hour: number): MessageKey {
  if (hour >= 5 && hour < 12) return 'mobile.home.greetingMorning';
  if (hour >= 12 && hour < 18) return 'mobile.home.greetingAfternoon';
  return 'mobile.home.greetingEvening';
}
