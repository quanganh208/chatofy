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
/** The reader's own AI Contexts, as the More tab's library lists them. */
export const contextsQueryKey = ['translation-contexts', 'personal'] as const;

export function useAiContextChoice() {
  const { session } = useAuth();
  const { preferences } = useAccountPreferences();
  const available = useQuery({
    queryKey: availableContextsKey,
    queryFn: listAvailableTranslationContexts,
    enabled: session !== null,
  });
  const chosen = resolveContext(allContexts(available.data), preferences.contextId);

  return {
    available,
    chosen,
    /** What the session sends; undefined while none is chosen or it no longer exists. */
    hints: toHints(chosen),
    choose: (contextId: string | null) => updateAccountPreferences({ contextId }),
  };
}
