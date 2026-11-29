import { MAX_ZIP_BYTES, UpdateFailure } from './update-package';

/**
 * Fetches the newest release zip from the web app's `/extension/latest.zip`.
 *
 * From the web origin rather than GitHub because the web answers with
 * `Access-Control-Allow-Origin: *`, the same as `/extension/latest.json`, so an
 * extension page can read the bytes without a host permission. GitHub's asset
 * redirect lands on a storage host that this extension has no grant for.
 *
 * Bounded twice: a declared length over the cap is refused before reading, and the
 * body is counted as it arrives, because a missing or lying `Content-Length` must not
 * let a download grow without end.
 */

/** A release is a few MB; a minute is generous on a slow line and still ends. */
export const DOWNLOAD_TIMEOUT_MS = 60_000;

export function latestZipUrl(webBaseUrl: string): string {
  return new URL('/extension/latest.zip', webBaseUrl).toString();
}

/** The zip's bytes. Throws `UpdateFailure` for every failure, never anything else. */
export async function downloadLatestZip(
  webBaseUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetchImpl(latestZipUrl(webBaseUrl), {
      // The newest build is the point; a cached older zip would only be refused as
      // "not newer" after the whole download.
      cache: 'no-store',
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
  } catch (error) {
    throw new UpdateFailure('download', `request failed: ${(error as Error).message}`);
  }
  if (response.status === 404) throw new UpdateFailure('no-release', 'no release published');
  if (!response.ok || !response.body) {
    throw new UpdateFailure('download', `answered ${response.status}`);
  }
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_ZIP_BYTES) {
    await response.body.cancel().catch(() => undefined);
    throw new UpdateFailure('bad-package', `declared ${declared} bytes`);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > MAX_ZIP_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new UpdateFailure('bad-package', `more than ${MAX_ZIP_BYTES} bytes`);
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof UpdateFailure) throw error;
    throw new UpdateFailure('download', `body failed: ${(error as Error).message}`);
  }

  const zip = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    zip.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return zip;
}
