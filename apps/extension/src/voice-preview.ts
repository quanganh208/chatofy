import { ApiClientError, createApiClient, previewVoice } from '@chatofy/api-client';
import type { VoicePreviewRequest, VoicePreviewResponse } from '@chatofy/types';
import { getUsableAccessToken } from './access-token';

/**
 * The server's fixed sample sentence for a language, spoken in a voice the
 * reader has not saved yet (`POST /translate/voices/preview`).
 *
 * `unavailable` is the one failure with its own wording: the speech backend
 * does not serve this language right now (503), which the reader fixes by
 * choosing another language, not by pressing again. Everything else — signed
 * out, the per-account limit (429), the network, a body that drifted — is
 * `failed`, and pressing again later is the right answer to all of it.
 */
export type VoicePreviewResult =
  { ok: true; audio: VoicePreviewResponse } | { ok: false; reason: 'unavailable' | 'failed' };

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
    return {
      ok: false,
      reason: err instanceof ApiClientError && err.status === 503 ? 'unavailable' : 'failed',
    };
  }
}
