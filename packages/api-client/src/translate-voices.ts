import {
  voicePreviewResponseSchema,
  type VoicePreviewRequest,
  type VoicePreviewResponse,
} from '@chatofy/types';
import type { ApiClient } from './api-client.js';

/**
 * `POST /translate/voices/preview`: the server's fixed sample sentence for
 * `request.language`, spoken in the requested voice.
 *
 * Takes the bound client rather than a base URL, so the route keeps the same
 * auth headers, timeout and envelope parsing as every other call — it is
 * authenticated like the rest of the controller, and a bare fetch would 401.
 *
 * Errors are the client's usual ones: a language the speech backend cannot
 * speak arrives as an `ApiClientError` with status 503, and the per-account
 * limit as 429. An unknown `voice` token is not an error — the backend falls
 * back to the gender's voice, as it does during a call.
 */
export function previewVoice(
  client: Pick<ApiClient, 'apiFetch'>,
  request: VoicePreviewRequest,
): Promise<VoicePreviewResponse> {
  return client.apiFetch('/translate/voices/preview', voicePreviewResponseSchema, {
    method: 'POST',
    body: JSON.stringify(request),
  });
}
