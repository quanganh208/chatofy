import { isHttpUrl } from '../common/config/require-split-env';
import {
  INTERNAL_CALLER_HEADER,
  INTERNAL_TOKEN_HEADER,
  MIN_INTERNAL_TOKEN_LENGTH,
} from './internal-credentials';
import {
  internalTokenEnvKey,
  isInternalCaller,
  type InternalCaller,
} from './internal-route-allowlist';

/** Who this process is when it calls another service, and the token it proves it with. */
export interface InternalCallerIdentity {
  caller: InternalCaller;
  token: string;
}

/**
 * This process's caller identity from `SERVICE_NAME` and its own
 * `INTERNAL_TOKEN_<SELF>`. Throws when either is missing: an HTTP adapter is
 * only ever selected in a split service, and there an unset token must stop
 * the boot rather than send unauthenticated calls.
 */
export function internalCallerFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): InternalCallerIdentity {
  const caller = env.SERVICE_NAME;
  if (!isInternalCaller(caller)) {
    throw new Error(
      `SERVICE_NAME must name a calling service, got ${String(caller)}`,
    );
  }
  const token = env[internalTokenEnvKey(caller)];
  if (!token || token.length < MIN_INTERNAL_TOKEN_LENGTH) {
    throw new Error(
      `${internalTokenEnvKey(caller)} must be at least ${MIN_INTERNAL_TOKEN_LENGTH} characters`,
    );
  }
  return { caller, token };
}

/**
 * A peer service's base URL from the raw environment. Throws at boot when it
 * is missing or not http(s), rather than on every request after.
 */
export function requiredServiceUrl(
  key: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const value = env[key];
  if (value === undefined || !isHttpUrl(value)) {
    throw new Error(`${key} must be an http(s) URL`);
  }
  return value;
}

/** The request never got an answer: timeout, refused, reset or unresolvable. */
export class InternalTransportError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'InternalTransportError';
  }
}

export interface InternalResponse {
  status: number;
  body: unknown;
}

export interface InternalRequestOptions {
  baseUrl: string;
  identity: InternalCallerIdentity;
  timeoutMs: number;
  /** Extra headers, e.g. a forwarded user token. */
  headers?: Record<string, string>;
  /** Injected in specs; the global fetch otherwise. */
  fetchImpl?: typeof fetch;
}

/** Codes that mean the connection was never made, so nothing reached the server. */
const CONNECT_ERRORS = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
]);

function connectCode(err: unknown): string | undefined {
  const cause = (err as { cause?: { code?: unknown } } | null)?.cause;
  return typeof cause?.code === 'string' ? cause.code : undefined;
}

/**
 * One internal call. Retries once, and only when the connection was never
 * made, so a request the server may have acted on is never sent twice by this
 * helper. Any other failure to get an answer is an `InternalTransportError`;
 * every answer, whatever its status, is returned for the caller to map.
 */
export async function internalRequest(
  options: InternalRequestOptions,
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
): Promise<InternalResponse> {
  const doFetch = options.fetchImpl ?? fetch;
  const url = new URL(path, options.baseUrl).toString();
  const init = (): RequestInit => ({
    method,
    headers: {
      [INTERNAL_CALLER_HEADER]: options.identity.caller,
      [INTERNAL_TOKEN_HEADER]: options.identity.token,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...options.headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(options.timeoutMs),
  });
  for (let attempt = 0; ; attempt += 1) {
    let res: Response;
    try {
      res = await doFetch(url, init());
    } catch (err) {
      const code = connectCode(err);
      if (attempt === 0 && code !== undefined && CONNECT_ERRORS.has(code))
        continue;
      throw new InternalTransportError(
        `${method} ${path} failed: ${code ?? String(err)}`,
        {
          cause: err,
        },
      );
    }
    let text: string;
    try {
      text = await res.text();
    } catch (err) {
      // The answer started and then broke off (timeout, reset): the server
      // may have acted, so this is never retried here.
      throw new InternalTransportError(
        `${method} ${path} answer was cut off: ${String(err)}`,
        { cause: err },
      );
    }
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }
    return { status: res.status, body: parsed };
  }
}
