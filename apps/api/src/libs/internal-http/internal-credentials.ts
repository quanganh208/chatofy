import { timingSafeEqual } from 'node:crypto';

import {
  INTERNAL_CALLERS,
  internalRouteFor,
  internalTokenEnvKey,
  isInternalCaller,
  type InternalCaller,
} from './internal-route-allowlist';

/** The headers every internal request carries. */
export const INTERNAL_CALLER_HEADER = 'x-internal-caller';
export const INTERNAL_TOKEN_HEADER = 'x-internal-token';

/** The shortest token accepted; shorter is treated as unset. */
export const MIN_INTERNAL_TOKEN_LENGTH = 32;

/**
 * The caller tokens this process accepts, read once from the environment. A
 * process that mounts no internal route holds none, and then every internal
 * request is refused.
 */
export function acceptedInternalTokens(
  env: NodeJS.ProcessEnv = process.env,
): ReadonlyMap<InternalCaller, Buffer> {
  const tokens = new Map<InternalCaller, Buffer>();
  for (const caller of INTERNAL_CALLERS) {
    const value = env[internalTokenEnvKey(caller)];
    if (value && value.length >= MIN_INTERNAL_TOKEN_LENGTH)
      tokens.set(caller, Buffer.from(value));
  }
  return tokens;
}

function tokenMatches(expected: Buffer, presented: string): boolean {
  const given = Buffer.from(presented);
  // Length first: timingSafeEqual throws on unequal lengths. The length of a
  // 32+ character random token is not a secret worth hiding.
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export type InternalVerdict = 'allowed' | 'unauthenticated' | 'forbidden';

/**
 * Whether a request to the canonical internal `path` may pass: the caller is
 * known, its token is the one configured for it, and the route lets it in.
 * An empty or missing header is unauthenticated, never a wildcard.
 */
export function judgeInternalRequest(
  path: string,
  callerHeader: unknown,
  tokenHeader: unknown,
  tokens: ReadonlyMap<InternalCaller, Buffer>,
): InternalVerdict {
  if (
    !isInternalCaller(callerHeader) ||
    typeof tokenHeader !== 'string' ||
    !tokenHeader
  ) {
    return 'unauthenticated';
  }
  const expected = tokens.get(callerHeader);
  if (!expected || !tokenMatches(expected, tokenHeader))
    return 'unauthenticated';
  const route = internalRouteFor(path);
  if (!route || !route.callers.includes(callerHeader)) return 'forbidden';
  return 'allowed';
}
