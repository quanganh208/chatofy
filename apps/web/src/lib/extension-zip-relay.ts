/**
 * The newest extension build's zip bytes, fetched from its release asset and kept in
 * process for `/extension/latest.zip`.
 *
 * A release asset never changes under the same URL, so the bytes are held until the
 * release lookup names a different `assetUrl`. Requests that arrive while the asset is
 * still downloading share that one fetch instead of each pulling the same megabytes
 * from GitHub. A failure is never kept: the next request tries again.
 */

/** The extension refuses a larger download too; a release is a few MB. */
const MAX_ZIP_BYTES = 20 * 1024 * 1024;
/** Bounds the relay when GitHub's storage stalls mid-body. */
const ZIP_FETCH_TIMEOUT_MS = 30_000;

type ZipBytes = Uint8Array<ArrayBuffer>;

/** The one asset held: its bytes once fetched, or the fetch still under way. */
let held: { assetUrl: string; bytes: Promise<ZipBytes | null> } | null = null;

/** Forgets the held zip. For specs. */
export function resetExtensionZipMemo(): void {
  held = null;
}

/** The asset's bytes, or null when it cannot be had whole within the bounds. */
async function fetchAsset(url: string): Promise<ZipBytes | null> {
  try {
    const response = await fetch(url, {
      // Never into Next's data cache: it is a multi-megabyte body, held here instead.
      cache: 'no-store',
      redirect: 'follow',
      signal: AbortSignal.timeout(ZIP_FETCH_TIMEOUT_MS),
      headers: { 'user-agent': 'chatofy-web' },
    });
    if (!response.ok || !response.body) {
      console.warn(`[extension-zip] asset answered ${response.status}`);
      return null;
    }
    if (Number(response.headers.get('content-length')) > MAX_ZIP_BYTES) {
      await response.body.cancel();
      console.warn('[extension-zip] asset declares more than the bound');
      return null;
    }
    const chunks: Uint8Array[] = [];
    let received = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > MAX_ZIP_BYTES) {
        await reader.cancel();
        console.warn('[extension-zip] asset grew past the bound');
        return null;
      }
      chunks.push(value);
    }
    const zip = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      zip.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return zip;
  } catch (error) {
    // Network failure, or the timeout's AbortError.
    console.warn('[extension-zip] asset fetch failed:', (error as Error).message);
    return null;
  }
}

/**
 * The zip at `assetUrl`, or null when it could not be fetched whole. Fetched once per
 * asset URL; concurrent callers share the fetch; a null result is dropped so the next
 * call fetches again.
 */
export function extensionZipBytes(assetUrl: string): Promise<ZipBytes | null> {
  if (held?.assetUrl === assetUrl) return held.bytes;
  const entry = {
    assetUrl,
    bytes: fetchAsset(assetUrl).then((bytes) => {
      // Only this entry's own failure is dropped; a newer asset may have replaced it.
      if (bytes === null && held === entry) held = null;
      return bytes;
    }),
  };
  held = entry;
  return entry.bytes;
}
