import { AsyncLocalStorage } from 'node:async_hooks';

import type { NextFunction, Request, Response } from 'express';

/** The access token of the user a ledger call is made for. */
export interface RequestCredential {
  accessToken: string;
}

const storage = new AsyncLocalStorage<RequestCredential>();

/**
 * Carries the acting user's access token to the ledger client, so billing can
 * check that a `debit` or `open-lease` is for the user who asked, without
 * every port method growing a token parameter. The same shape as
 * `llmCallScope`: `run` scopes a callback, `current` reads it.
 */
export const requestCredential = {
  run<T>(credential: RequestCredential, fn: () => T): T {
    return storage.run(credential, fn);
  },
  current(): RequestCredential | undefined {
    return storage.getStore();
  },
};

/** Pulls the bearer token out of `Authorization`, as `JwtAuthGuard` does. */
function bearerOf(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return undefined;
  const [scheme, token] = header.split(' ');
  return scheme === 'Bearer' && token ? token : undefined;
}

/**
 * Express middleware that scopes each HTTP request to its bearer token. It
 * never authenticates: `JwtAuthGuard` still decides whether the request
 * proceeds. A socket upgrade does not pass through Express middleware, so the
 * meter scopes its own lease calls to the token the connection was opened with.
 */
export function requestCredentialMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const accessToken = bearerOf(req);
  if (!accessToken) return next();
  requestCredential.run({ accessToken }, next);
}
