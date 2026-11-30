import { sendEnvelopeError } from '../common/middleware/narrow-body-limits';
import type { NextFunction, Request, Response } from 'express';

import {
  acceptedInternalTokens,
  INTERNAL_CALLER_HEADER,
  INTERNAL_TOKEN_HEADER,
  judgeInternalRequest,
} from './internal-credentials';
import type { InternalCaller } from './internal-route-allowlist';

/**
 * The path exactly as a router might come to read it: percent-decoded,
 * lower-cased, with runs of slashes collapsed. `/Internal`, `/INTERNAL`,
 * `/%2Finternal` and `//internal` all land on `/internal`.
 */
export function canonicalPath(rawUrl: string): string {
  const path = rawUrl.split('?')[0] ?? '';
  let decoded = path;
  // Decoded until stable, so a double-encoded `%252F` cannot slip past.
  for (let i = 0; i < 3; i += 1) {
    let next: string;
    try {
      next = decodeURIComponent(decoded);
    } catch {
      break;
    }
    if (next === decoded) break;
    decoded = next;
  }
  return decoded.toLowerCase().replace(/\/{2,}/g, '/');
}

/**
 * Every entrypoint mounts this before anything else (`applyServiceEdge`). A
 * request whose canonical path is under `/internal` passes only when it is
 * spelled canonically AND carries a valid token for that route; anything else
 * is a 404, so an outside caller cannot even learn the internal API exists.
 * Mounted in the monolith too, where no internal route exists and no token is
 * configured, so every `/internal` request there is a 404.
 */
export function createInternalPathMiddleware(
  tokens: ReadonlyMap<InternalCaller, Buffer> = acceptedInternalTokens(),
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    const raw = req.originalUrl ?? req.url;
    const canonical = canonicalPath(raw);
    if (!canonical.startsWith('/internal')) return next();
    const spelledCanonically = (raw.split('?')[0] ?? '') === canonical;
    const verdict = judgeInternalRequest(
      canonical,
      req.headers[INTERNAL_CALLER_HEADER],
      req.headers[INTERNAL_TOKEN_HEADER],
      tokens,
    );
    if (!spelledCanonically || verdict !== 'allowed') {
      // Answered here: an error passed to `next` from `app.use` middleware
      // reaches express's HTML handler, not the API's error envelope.
      sendEnvelopeError(req, res, 404, 'NOT_FOUND', 'Not Found');
      return;
    }
    next();
  };
}
