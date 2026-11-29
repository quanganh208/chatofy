import type { VoicePreviewResponse } from '@chatofy/types';

/** What a preview is synthesized from; the output is a function of these alone. */
export interface VoicePreviewKey {
  language: string;
  gender: string;
  voice?: string;
  speed?: number;
}

/**
 * Recently spoken voice samples, kept so the same request is not synthesized
 * twice in a row.
 *
 * The sample sentence is the server's, so a preview's audio depends only on its
 * language, voice, gender and speed — and a reader comparing voices presses the
 * same few again and again, as does every account previewing the defaults. Each
 * miss runs on the speech sidecar that serves live calls, which is the box's
 * scarce resource; the per-account throttle bounds one account, and this bounds
 * the repeats across all of them.
 *
 * A pending synthesis is shared too, so a burst of identical requests costs one
 * synthesis. A failure is not kept: the next request tries again.
 *
 * Bounded by count and age. In memory and per process on purpose: losing it on
 * a restart costs one synthesis per entry, and the entries are a few hundred KB
 * of base64 each, so the count bound is also the memory bound.
 */
export class VoicePreviewCache {
  private readonly entries = new Map<
    string,
    { storedAt: number; value: Promise<VoicePreviewResponse> }
  >();

  constructor(
    private readonly maxEntries = 32,
    private readonly ttlMs = 10 * 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  get(
    key: VoicePreviewKey,
    synthesize: () => Promise<VoicePreviewResponse>,
  ): Promise<VoicePreviewResponse> {
    const id = JSON.stringify([
      key.language,
      key.gender,
      key.voice ?? null,
      key.speed ?? null,
    ]);
    const hit = this.entries.get(id);
    if (hit && this.now() - hit.storedAt < this.ttlMs) {
      // Re-inserted so the map's insertion order stays least recently used first.
      this.entries.delete(id);
      this.entries.set(id, hit);
      return hit.value;
    }
    if (hit) this.entries.delete(id);

    const value = synthesize();
    const entry = { storedAt: this.now(), value };
    this.entries.set(id, entry);
    value.catch(() => {
      if (this.entries.get(id) === entry) this.entries.delete(id);
    });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
    return value;
  }
}
