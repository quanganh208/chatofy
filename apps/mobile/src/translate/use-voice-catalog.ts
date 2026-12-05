/**
 * One language's voice catalog as web reads it: the voices AND whether the engine
 * honours a speaking rate (`speedAdjustable`), which decides if Speed is offered.
 * Read with the shared contract's schema, so an absent flag stays "unknown" and keeps
 * the control, as web does. Its own key beside Settings' voice list, because that
 * list's parse drops the flag.
 */

import { useQuery } from '@tanstack/react-query';
import { ttsVoiceCatalogSchema, type LanguageCode } from '@chatofy/types';
import { api } from '@/clients/api-client';

export function useVoiceCatalog(language: LanguageCode, enabled = true) {
  return useQuery({
    queryKey: ['voices', language, 'catalog'],
    queryFn: () =>
      api.apiFetch(
        `/translate/voices?language=${encodeURIComponent(language)}`,
        ttsVoiceCatalogSchema,
      ),
    staleTime: 5 * 60_000,
    enabled,
  });
}
