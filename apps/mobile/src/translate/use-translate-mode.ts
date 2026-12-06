/**
 * The translate screen's mode. Home opens it in either mode (`?mode=two-way`);
 * otherwise it opens the way it was last left. A mode asked for while a conversation
 * runs is not applied.
 */

import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { parseConversationMode, readRememberedMode, rememberMode } from './remembered-mode';
import type { ConversationMode } from './translate-mode';

export function useTranslateMode(running: boolean) {
  const params = useLocalSearchParams<{ mode?: string }>();
  const router = useRouter();
  const [mode, setMode] = useState<ConversationMode>(
    () => parseConversationMode(params.mode) ?? readRememberedMode(),
  );

  // Honoured when the ask arrives on an already-open screen too, adjusted during
  // render rather than in an effect.
  const asked = parseConversationMode(params.mode);
  const [seenAsk, setSeenAsk] = useState(asked);
  if (asked !== seenAsk) {
    setSeenAsk(asked);
    if (asked && !running) setMode(asked);
  }
  // The tab stays mounted, so the same ask again would arrive as an unchanged param and
  // be missed. Clearing it once read makes every ask from Home a change.
  useEffect(() => {
    if (asked) router.setParams({ mode: undefined });
  }, [asked, router]);
  useEffect(() => rememberMode(mode), [mode]);

  return [mode, setMode] as const;
}
