import type { KeyObject } from 'node:crypto';
import type { IdentityJwks } from '@chatofy/types/internal';

import { importEd25519Jwk } from '../auth-guard/access-token-keys';
import { IdentityUnavailableError } from './identity-unavailable.error';

/** A held key set is re-read in the background of a lookup after this long. */
export const JWKS_REFRESH_MS = 10 * 60_000;
/** An unknown `kid` triggers a re-read at most this often. */
export const JWKS_UNKNOWN_KID_COOLDOWN_MS = 30_000;

export type JwksSource = () => Promise<IdentityJwks>;

/**
 * Identity's public signing keys, held in memory by a service that verifies
 * access tokens without being able to sign them.
 *
 * Failure rules, each chosen so an identity problem can never read as "this
 * user's token is bad" — a 401 the web treats as a dead session:
 * - No keys held and none readable: `IdentityUnavailableError` (503).
 * - A key set identity answers EMPTY is treated the same: identity without a
 *   key cannot have signed anything, so it is misconfigured, not saying no.
 * - A re-read that fails while keys are held keeps serving them, with no
 *   hard expiry: one key, rotated only by redeploying identity.
 * - A `kid` not held triggers one re-read (single-flight, at most every
 *   30 s); still unknown after it, the token is the problem (null → 401).
 */
export class JwksKeyCache {
  private keys: Map<string, KeyObject> | null = null;
  private readAt = 0;
  private unknownKidReadAt = 0;
  private inFlight: Promise<void> | null = null;

  constructor(
    private readonly source: JwksSource,
    private readonly now: () => number = Date.now,
  ) {}

  async keyFor(kid: string): Promise<KeyObject | null> {
    if (!this.keys) {
      await this.read();
    } else if (this.now() - this.readAt >= JWKS_REFRESH_MS) {
      await this.read().catch(() => undefined);
    }
    const held = this.keys?.get(kid);
    if (held) return held;
    // A read already under way may be the one that brings this kid: wait for
    // it rather than refusing a token the cooldown merely raced.
    if (this.inFlight) {
      await this.inFlight.catch(() => undefined);
      const fresh = this.keys?.get(kid);
      if (fresh) return fresh;
    }
    if (this.now() - this.unknownKidReadAt < JWKS_UNKNOWN_KID_COOLDOWN_MS) {
      return null;
    }
    this.unknownKidReadAt = this.now();
    await this.read().catch(() => undefined);
    return this.keys?.get(kid) ?? null;
  }

  /** One read at a time; every concurrent caller awaits the same one. */
  private read(): Promise<void> {
    this.inFlight ??= this.readOnce().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async readOnce(): Promise<void> {
    let jwks: IdentityJwks;
    try {
      jwks = await this.source();
    } catch (err) {
      if (this.keys) {
        // Keep serving the held keys, and try again in 30 s rather than on
        // every request: an outage must not add identity's timeout to each.
        this.readAt =
          this.now() - JWKS_REFRESH_MS + JWKS_UNKNOWN_KID_COOLDOWN_MS;
        throw err;
      }
      throw err instanceof IdentityUnavailableError
        ? err
        : new IdentityUnavailableError('identity keys unreadable', {
            cause: err,
          });
    }
    const keys = new Map<string, KeyObject>();
    for (const jwk of jwks.keys) {
      const key = importEd25519Jwk(jwk);
      if (key) keys.set(jwk.kid, key);
    }
    if (keys.size === 0) {
      if (this.keys) {
        this.readAt =
          this.now() - JWKS_REFRESH_MS + JWKS_UNKNOWN_KID_COOLDOWN_MS;
        throw new Error('identity answered no usable key');
      }
      throw new IdentityUnavailableError('identity has no usable signing key');
    }
    this.keys = keys;
    this.readAt = this.now();
  }
}
