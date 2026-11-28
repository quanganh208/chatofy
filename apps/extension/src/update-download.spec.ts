import { describe, expect, it, vi } from 'vitest';
import { downloadLatestZip, latestZipUrl } from './update-download';
import { MAX_ZIP_BYTES, UpdateFailure, type UpdateFailureReason } from './update-package';

async function reason(run: () => Promise<unknown>): Promise<UpdateFailureReason> {
  const error: unknown = await run().then(
    () => new Error('expected an UpdateFailure'),
    (caught: unknown) => caught,
  );
  if (error instanceof UpdateFailure) return error.reason;
  throw error;
}

/** A body that arrives in `chunks` pieces of `size` bytes, with no declared length. */
function streamed(chunks: number, size: number): Response {
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent === chunks) return controller.close();
      sent += 1;
      controller.enqueue(new Uint8Array(size));
    },
  });
  return new Response(body, { status: 200 });
}

describe('downloadLatestZip', () => {
  it('asks the web app for latest.zip, uncached, and returns every byte', async () => {
    const fetchImpl = vi.fn<typeof fetch>(() => Promise.resolve(streamed(3, 1000)));
    const zip = await downloadLatestZip('https://chatofy.example', fetchImpl);
    expect(zip.byteLength).toBe(3000);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('https://chatofy.example/extension/latest.zip');
    expect(init?.cache).toBe('no-store');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('names the route under the web origin', () => {
    expect(latestZipUrl('http://localhost:3101')).toBe(
      'http://localhost:3101/extension/latest.zip',
    );
  });

  it('reads 404 as no release, and any other failure as a failed download', async () => {
    const answer = (status: number) => () => Promise.resolve(new Response(null, { status }));
    expect(await reason(() => downloadLatestZip('https://x.example', answer(404)))).toBe(
      'no-release',
    );
    expect(await reason(() => downloadLatestZip('https://x.example', answer(502)))).toBe(
      'download',
    );
    const offline = () => Promise.reject(new TypeError('Failed to fetch'));
    expect(await reason(() => downloadLatestZip('https://x.example', offline))).toBe('download');
  });

  it('refuses a declared length over the bound before reading the body', async () => {
    const pull = vi.fn();
    const response = new Response(new ReadableStream({ pull }), {
      headers: { 'content-length': String(MAX_ZIP_BYTES + 1) },
    });
    expect(
      await reason(() => downloadLatestZip('https://x.example', () => Promise.resolve(response))),
    ).toBe('bad-package');
  });

  it('stops reading once an undeclared body passes the bound', async () => {
    const chunk = 1024 * 1024;
    const response = streamed(Math.ceil(MAX_ZIP_BYTES / chunk) + 5, chunk);
    expect(
      await reason(() => downloadLatestZip('https://x.example', () => Promise.resolve(response))),
    ).toBe('bad-package');
  });
});
