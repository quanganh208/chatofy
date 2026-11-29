import { ApiClientError, createApiClient, previewVoice } from '@chatofy/api-client';
import type { VoicePreviewRequest, VoicePreviewResponse } from '@chatofy/types';
import { withUsableAccessToken } from './access-token';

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
    const attempt = await withUsableAccessToken(
      apiBaseUrl,
      (accessToken) => requestPreview(apiBaseUrl, accessToken, request),
      (result) => !result.ok && result.status === 401,
    );
    if (attempt === null) return { ok: false, reason: 'failed' };
    if (attempt.ok) return attempt;
    const { status } = attempt;
    return {
      ok: false,
      reason: status === 503 ? 'unavailable' : status === 429 ? 'rateLimited' : 'failed',
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** One request; a refusal comes back with its status, so a 401 can be retried. */
async function requestPreview(
  apiBaseUrl: string,
  accessToken: string,
  request: VoicePreviewRequest,
): Promise<{ ok: true; audio: VoicePreviewResponse } | { ok: false; status?: number }> {
  const client = createApiClient({
    baseUrl: apiBaseUrl,
    getHeaders: () => ({ authorization: `Bearer ${accessToken}` }),
  });
  try {
    return { ok: true, audio: await previewVoice(client, request) };
  } catch (err) {
    return { ok: false, status: err instanceof ApiClientError ? err.status : undefined };
  }
}
