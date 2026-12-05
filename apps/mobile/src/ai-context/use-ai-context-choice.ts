/**
 * The AI Context the next conversation starts with: the account's `contextId`
 * preference (the one web's selector writes too), resolved against every context the
 * reader may use. Choosing writes the preference, so the choice follows the reader to
 * web and back.
 */

import { useQuery } from '@tanstack/react-query';
import { listAvailableTranslationContexts } from '@/clients/api-client';
import { updateAccountPreferences, useAccountPreferences } from '@/preferences/account-preferences';
import { useAuth } from '@/providers/auth-provider';
import { allContexts, resolveContext, toHints } from './context-hints';

export const availableContextsKey = ['translation-contexts', 'available'] as const;

export function useAiContextChoice() {
  const { session } = useAuth();
  const { preferences } = useAccountPreferences();
  const available = useQuery({
    queryKey: availableContextsKey,
    queryFn: listAvailableTranslationContexts,
    enabled: session !== null,
  });
  const chosen = resolveContext(allContexts(available.data), preferences.contextId);
  const stored = preferences.contextId !== null;

  return {
    available,
    chosen,
    /** What the session sends; undefined while none is chosen or it no longer exists. */
    hints: toHints(chosen),
    /**
     * A stored choice resolves against a list that is not here yet: Start waits for
     * it, or the conversation would run with no context and nothing would say so.
     */
    awaitingContext: stored && available.isLoading,
    /**
     * The list failed: Start stays pressable — a reader may start unhinted on
     * purpose — and the screen says that is what pressing it does.
     */
    contextUnready: stored && available.isError,
    choose: (contextId: string | null) => updateAccountPreferences({ contextId }),
  };
}
