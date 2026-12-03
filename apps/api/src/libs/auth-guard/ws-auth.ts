import { HttpException, Logger } from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import { WS_SUBPROTOCOL, tokenFromSubprotocols } from '@chatofy/types';

/**
 * What the gateway needs from the auth adapter, and nothing more.
 *
 * Returns the verified claims rather than `unknown`: the gateway records which
 * user each open socket belongs to, so a completed password reset can close
 * them. Without a subject coming back from here the server cannot name a live
 * socket's owner, and revocation would stop at the upgrade — leaving a stolen
 * token streaming the victim's audio and transcripts for the rest of its seven
 * days, across the very reset performed to stop it.
 */
export type TokenVerifier = (
  token: string,
) => Promise<{ sub: string; iat?: unknown }>;

/** The subset of `ws`'s verifyClient callback argument this code reads. */
export interface UpgradeInfo {
  req: Pick<IncomingMessage, 'headers'>;
}

/** `ws`'s async verifyClient callback. */
export type VerifyCallback = (
  verified: boolean,
  code?: number,
  message?: string,
) => void;

/**
 * Where a passing upgrade records whose token it carried.
 *
 * Stamped onto the upgrade REQUEST rather than handed to a callback, because
 * `ws` passes that same request object to the `connection` event — so the socket
 * and its owner arrive together and cannot be mismatched. A "remember the last
 * verified subject" variable would look equivalent and is not: an upgrade that
 * passes verification and then aborts (the peer hangs up between the two) leaves
 * that value behind for the NEXT socket to pick up, and a misattributed socket
 * means a reset closes the wrong person's connection and leaves the right one
 * open.
 *
 * A symbol, so nothing can collide with it or reach it by guessing a name.
 */
export const VERIFIED_USER_ID = Symbol('verifiedUserId');

/**
 * The bearer token an upgrade request offered, or null.
 *
 * Re-read from the request rather than stashed alongside the subject: the header
 * is already there, and keeping a second copy of a live credential on a
 * long-lived object earns nothing.
 */
export function tokenFromUpgradeRequest(req: unknown): string | null {
  if (typeof req !== 'object' || req === null) return null;
  const { headers } = req as { headers?: Record<string, unknown> };
  const header = headers?.['sec-websocket-protocol'];
  return tokenFromSubprotocols(
    Array.isArray(header) ? header.join(',') : (header as string | undefined),
  );
}

/**
 * The verified token's `iat`, stamped beside the subject, so a revoke can tell
 * a socket opened before it from one opened after.
 */
export const VERIFIED_ISSUED_AT = Symbol('verifiedIssuedAt');

/** Reads back what {@link VERIFIED_ISSUED_AT} stamped, or undefined. */
export function verifiedIssuedAt(req: unknown): number | undefined {
  if (typeof req !== 'object' || req === null) return undefined;
  const value = (req as Record<symbol, unknown>)[VERIFIED_ISSUED_AT];
  return typeof value === 'number' ? value : undefined;
}

/** Reads back what {@link VERIFIED_USER_ID} stamped, or undefined. */
export function verifiedUserId(req: unknown): string | undefined {
  if (typeof req !== 'object' || req === null) return undefined;
  const value = (req as Record<symbol, unknown>)[VERIFIED_USER_ID];
  return typeof value === 'string' ? value : undefined;
}

/**
 * Whether a failed token check means "this credential is no good" (refuse:
 * 401 at the upgrade, 1008 on a live socket) rather than "the check itself
 * could not run" (a fault: 503, 1013). The verifier collapses every bad-token
 * case to a 401; anything else — the revocation read failing, identity
 * unreachable — is infrastructure. Reading it as a refusal would end a
 * signed-in user's conversation for good over a blip: clients reconnect after
 * 1013 and never after 1008.
 */
export function isAuthRefusal(err: unknown): boolean {
  return err instanceof HttpException && [401, 403].includes(err.getStatus());
}

/** How deep {@link describeWithCauses} follows `cause`; the chain is short. */
const MAX_CAUSE_DEPTH = 4;

/**
 * An error's message followed by each `cause` under it, outermost first.
 *
 * "Identity is unavailable" on its own does not say whether the call timed
 * out, was refused or got a 5xx, and each points somewhere else (DNS and the
 * tunnel, identity's pod, identity's own errors). The cause chain carries that,
 * and messages only: never headers, so no credential reaches the log.
 */
export function describeWithCauses(err: unknown): string {
  const parts: string[] = [];
  let current: unknown = err;
  for (let depth = 0; current != null && depth < MAX_CAUSE_DEPTH; depth += 1) {
    parts.push(
      current instanceof Error
        ? `${current.name}: ${current.message}`
        : typeof current === 'string'
          ? current
          : 'non-error value',
    );
    current = current instanceof Error ? current.cause : undefined;
  }
  return parts.join(' <- ');
}

/** The close code for a live socket whose re-check failed with `err`. */
export const closeCodeForFailedRecheck = (err: unknown): 1008 | 1013 =>
  isAuthRefusal(err) ? 1008 : 1013;

/**
 * Refuses an unauthenticated WebSocket **at the HTTP upgrade**, before a socket
 * exists.
 *
 * This is deliberately not a check inside `handleConnection`. Nest's
 * web-sockets-controller emits the connection event synchronously and binds
 * every @SubscribeMessage handler on the very next line, and it discards
 * whatever `handleConnection` returns — so an async check there leaves handlers
 * bound and dispatching while verification is still in flight, and a *rejected*
 * verification becomes an unhandled rejection, which Node 24 turns into a
 * process exit. Refusing here removes that window by construction: `ws` calls
 * this inside `handleUpgrade` and aborts before it ever constructs a WebSocket,
 * so there is no socket, no bound handler, and no race to gate.
 *
 * No header, no token or a refused token lands on `cb(false, 401)`. A
 * verifier that fails for any other reason (see `isAuthRefusal`) is a fault
 * and lands on `cb(false, 503)`, so a client that can read the status does not
 * mistake an outage for a dead session. Errors are handled inside the
 * callback, so nothing escapes as a floating rejection.
 */
export function createVerifyClient(verify: TokenVerifier, logger?: Logger) {
  return function verifyClient(info: UpgradeInfo, cb: VerifyCallback): void {
    const header = info.req.headers['sec-websocket-protocol'];
    const token = tokenFromSubprotocols(
      Array.isArray(header) ? header.join(',') : header,
    );

    if (!token) {
      cb(false, 401, 'Unauthorized');
      return;
    }

    verify(token).then(
      (claims) => {
        // Stamped BEFORE `cb(true)`. `ws` builds the WebSocket inside that
        // callback and emits `connection` from it, carrying this same request —
        // so by the time the gateway sees the socket, the subject is already on
        // the object it is handed.
        (info.req as Record<symbol, unknown>)[VERIFIED_USER_ID] = claims.sub;
        (info.req as Record<symbol, unknown>)[VERIFIED_ISSUED_AT] = claims.iat;
        cb(true);
      },
      (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        if (!isAuthRefusal(err)) {
          logger?.warn(
            `could not check a socket upgrade: ${describeWithCauses(err)}`,
          );
          cb(false, 503, 'Service Unavailable');
          return;
        }
        logger?.debug(`refused a socket upgrade: ${message}`);
        cb(false, 401, 'Unauthorized');
      },
    );
  };
}

/**
 * Selects the subprotocol, and only ever the name.
 *
 * Returning false, or selecting nothing, both break the client: a browser closes
 * a connection whose handshake selected none of its offered subprotocols
 * immediately after that handshake succeeds. Echoing the token would put the
 * credential back on the wire in a response header for no reason.
 */
export function handleProtocols(): string {
  return WS_SUBPROTOCOL;
}
