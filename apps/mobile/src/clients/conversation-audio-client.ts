/**
 * A stored conversation's recording, as bytes. The one API route that answers with
 * a raw body instead of the `{ success, data }` envelope, so it is fetched here
 * rather than through `@chatofy/api-client`, which parses every response as JSON —
 * web reads it the same way, through its own raw fetch.
 *
 * The bearer is resolved exactly as every other call resolves it (renewed first when
 * it is about to expire), and a non-2xx answer throws the same `ApiClientError` the
 * JSON calls throw, so a caller reads one failure shape whichever route failed.
 */

import { ApiClientError } from '@chatofy/api-client';
import { API_BASE_URL } from '@/config/api-base-url';
import { authClient } from './auth-client';

export interface ConversationAudio {
  bytes: Uint8Array;
  /** The type the API stored the recording under, e.g. `audio/webm`. */
  contentType: string;
}

export async function fetchConversationAudio(
  conversationId: string,
  signal?: AbortSignal,
): Promise<ConversationAudio> {
  const token = await authClient.getAccessToken();
  const response = await fetch(
    `${API_BASE_URL}/conversations/${encodeURIComponent(conversationId)}/audio`,
    { method: 'GET', headers: { authorization: `Bearer ${token}` }, signal },
  );
  if (!response.ok) {
    throw new ApiClientError(
      {
        // The status is what callers branch on; 404 covers a foreign id, a missing
        // one and one with no recording alike.
        code: response.status === 404 ? 'NOT_FOUND' : 'INTERNAL_ERROR',
        message: `request failed with ${response.status}`,
      },
      response.status,
    );
  }
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get('content-type') ?? '',
  };
}
