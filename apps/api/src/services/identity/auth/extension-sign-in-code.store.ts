import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  REDIS_CLIENT,
  type RedisClient,
} from '../../../libs/redis/redis-client.provider';

/**
 * How long a code handed to the extension stays redeemable.
 *
 * The code travels from the web page to the extension over
 * `chrome.runtime.sendMessage` and is redeemed straight away, so a minute is
 * far more than the hop needs while still bounding how long a leaked code
 * (a screenshot, a log line) is worth anything.
 */
export const EXTENSION_CODE_TTL_SECONDS = 60;

/** What a code stands for while it lives in Redis. */
export interface ExtensionCodeEntry {
  userId: string;
  /** base64url(SHA-256(verifier)), exactly as the extension sent it. */
  codeChallenge: string;
  /**
   * When the code was minted, epoch seconds, FLOORED — the same convention as
   * a refresh family's `issuedAt`, so `isRevokedByPasswordChange` can refuse a
   * code minted before (or inside the second of) a password change.
   */
  issuedAt: number;
}

/** A freshly minted code and the moment it stops redeeming. */
export interface IssuedExtensionCode {
  /** The raw code — it exists here and in the HTTP response, nowhere else. */
  code: string;
  expiresAt: Date;
}

/** The Redis key for one code. Exported for the spec; nothing else builds it. */
export function extensionCodeKey(code: string): string {
  return `extcode:${createHash('sha256').update(code).digest('hex')}`;
}

/**
 * The only class that talks to Redis about extension sign-in codes.
 *
 * Two invariants live here:
 *
 * - Redis holds the SHA-256 of a code, never the code. Read access to Redis is
 *   therefore not the ability to sign in as anyone.
 * - Redeeming is a single `GETDEL`, so a code is spent by the first attempt
 *   whatever that attempt's verifier turns out to be. Two racing redemptions
 *   cannot both see the record, and a wrong guess costs the guesser the code.
 *
 * A Redis fault leaves this class as a thrown error rather than a "not found",
 * so the caller can answer 503 instead of a 401 the client would read as
 * "this code is dead".
 */
@Injectable()
export class ExtensionSignInCodeStore {
  private readonly logger = new Logger(ExtensionSignInCodeStore.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: RedisClient) {}

  /** Mints a code bound to this user and challenge; 256 bits of entropy. */
  async issue(
    userId: string,
    codeChallenge: string,
  ): Promise<IssuedExtensionCode> {
    const code = randomBytes(32).toString('base64url');
    const now = Date.now();
    const entry: ExtensionCodeEntry = {
      userId,
      codeChallenge,
      issuedAt: Math.floor(now / 1000),
    };
    // Expiry is computed before the write so the instant the caller is told
    // is never later than the one Redis enforces.
    const expiresAt = new Date(now + EXTENSION_CODE_TTL_SECONDS * 1000);
    await this.redis.set(extensionCodeKey(code), JSON.stringify(entry), {
      expiration: { type: 'EX', value: EXTENSION_CODE_TTL_SECONDS },
    });
    return { code, expiresAt };
  }

  /**
   * Spends a code and returns what it stood for, or null when there is
   * nothing to spend (never issued, expired, or already used).
   */
  async redeem(code: string): Promise<ExtensionCodeEntry | null> {
    const raw = await this.redis.getDel(extensionCodeKey(code));
    if (raw === null) return null;
    const entry = parseEntry(String(raw));
    if (!entry) {
      // Only this class writes these keys, so an unreadable record is a bug or
      // tampering, not a user mistake. Refused like any other dead code.
      this.logger.warn('Discarded an unreadable extension sign-in code record');
    }
    return entry;
  }
}

function parseEntry(raw: string): ExtensionCodeEntry | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { userId, codeChallenge, issuedAt } = value as Record<string, unknown>;
  if (
    typeof userId !== 'string' ||
    typeof codeChallenge !== 'string' ||
    typeof issuedAt !== 'number' ||
    !Number.isFinite(issuedAt)
  ) {
    return null;
  }
  return { userId, codeChallenge, issuedAt };
}
