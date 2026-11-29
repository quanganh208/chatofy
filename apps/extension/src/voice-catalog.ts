import { ttsVoiceCatalogSchema, type LanguageCode, type TtsVoice } from '@chatofy/types';
import { isUnauthorizedResponse, withUsableAccessToken } from './access-token';

/**
 * The voices one language can be spoken in, as the running speech backend
 * publishes them (`GET /translate/voices?language=xx`).
 *
 * The same catalog web's voice picker reads, so a token chosen here is one web
 * can show, and the reverse. Authenticated like the rest of the translate
 * routes, with a renewed token for the reason `translation-contexts.ts` gives.
 */

export interface VoiceCatalogResult {
  /**
   * `failed` covers every way of not knowing: signed out, an unreachable API, a
   * refusal, a body that does not parse. A picker shows that as a failure rather
   * than as an empty list, because a stopped sidecar and a backend that offers
   * one voice must never look the same.
   */
  status: 'ready' | 'failed';
  voices: TtsVoice[];
  /** Absent: an API that predates the field, read as "unknown", never as false. */
  speedAdjustable?: boolean;
}

const FAILED: VoiceCatalogResult = { status: 'failed', voices: [] };

/**
 * One answer per language for this context's life. The catalog is the
 * backend's, not the account's, so it does not move between page opens; a
 * failure is NOT kept, so the next ask after a sidecar comes back can succeed.
 */
const answers = new Map<string, Promise<VoiceCatalogResult>>();

/** Never throws: every failure reads as `{ status: 'failed' }`. */
export function listVoiceCatalog(
  apiBaseUrl: string,
  language: LanguageCode,
): Promise<VoiceCatalogResult> {
  const key = `${apiBaseUrl} ${language}`;
  const known = answers.get(key);
  if (known) return known;
  const asked = fetchVoiceCatalog(apiBaseUrl, language).then((result) => {
    if (result.status === 'failed') answers.delete(key);
    return result;
  });
  answers.set(key, asked);
  return asked;
}

async function fetchVoiceCatalog(
  apiBaseUrl: string,
  language: LanguageCode,
): Promise<VoiceCatalogResult> {
  try {
    const res = await withUsableAccessToken(
      apiBaseUrl,
      (accessToken) =>
        fetch(`${apiBaseUrl}/translate/voices?language=${encodeURIComponent(language)}`, {
          headers: { authorization: `Bearer ${accessToken}` },
        }),
      isUnauthorizedResponse,
    );
    if (res === null || !res.ok) return FAILED;
    const body = (await res.json().catch(() => null)) as { data?: unknown } | null;
    const parsed = ttsVoiceCatalogSchema.safeParse(body?.data);
    if (!parsed.success) return FAILED;
    const result: VoiceCatalogResult = { status: 'ready', voices: parsed.data.voices };
    if (parsed.data.speedAdjustable !== undefined) {
      result.speedAdjustable = parsed.data.speedAdjustable;
    }
    return result;
  } catch {
    // A token renewal that threw, or a fetch that never produced a response.
    return FAILED;
  }
}
