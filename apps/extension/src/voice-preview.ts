import { ApiClientError, createApiClient, previewVoice } from '@chatofy/api-client';
import type { VoicePreviewRequest, VoicePreviewResponse } from '@chatofy/types';
import { getUsableAccessToken } from './access-token';

/**
 * The server's fixed sample sentence for a language, spoken in a voice the
 * reader has not saved yet (`POST /translate/voices/preview`).
 *
 * Two failures have their own wording. `unavailable`: the speech backend does
 * not serve this language right now (503), which the reader fixes by choosing
 * another language, not by pressing again. `rateLimited`: the per-account limit
 * (429), where pressing again at once is exactly what does not help. Everything
 * else — signed out, the network, a body that drifted — is `failed`, and
 * pressing again is the right answer to it.
 */
export type VoicePreviewResult =
  | { ok: true; audio: VoicePreviewResponse }
  | { ok: false; reason: 'unavailable' | 'rateLimited' | 'failed' };

/** Never throws. */
export async function fetchVoicePreview(
  apiBaseUrl: string,
  request: VoicePreviewRequest,
): Promise<VoicePreviewResult> {
  try {
    const accessToken = await getUsableAccessToken(apiBaseUrl);
    if (accessToken === null) return { ok: false, reason: 'failed' };
    const client = createApiClient({
      baseUrl: apiBaseUrl,
      getHeaders: () => ({ authorization: `Bearer ${accessToken}` }),
    });
    return { ok: true, audio: await previewVoice(client, request) };
  } catch (err) {
    const status = err instanceof ApiClientError ? err.status : undefined;
    return {
      ok: false,
      reason: status === 503 ? 'unavailable' : status === 429 ? 'rateLimited' : 'failed',
    };
  }
}
