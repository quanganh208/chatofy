import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { isRevokedByPasswordChange } from '../auth-guard/password-change-revocation';
import {
  REVOKE_PUBLISHER,
  type RevokePublisherPort,
} from './revoke-publisher.port';

/**
 * What a transport offers so a completed password reset can close what it holds
 * open for that user.
 *
 * Deliberately says nothing about sockets. `AuthService` writes a new password
 * hash and asks for that user's live connections to end; whether those are
 * WebSockets, and how one is closed, is the transport's business and stays
 * inside it.
 */
export interface TerminableTransport {
  /**
   * Closes every live connection of `userId` whose token was issued before
   * `revokedAt`, by {@link isRevokedBeforeStamp}. Returns how many.
   */
  closeSessionsFor(userId: string, revokedAt: Date): number;
}

/**
 * Whether a socket opened with a token issued at `issuedAtSeconds` falls to a
 * revoke stamped `revokedAt`: the rule every access-token check uses, so a
 * socket and a REST call agree. A socket whose `iat` is unknown falls.
 *
 * It is what lets a revoke arrive late, from another process, and still be
 * right: a socket opened after the revoke, with a fresh token, survives it.
 */
export const isRevokedBeforeStamp = (
  issuedAtSeconds: unknown,
  revokedAt: Date,
): boolean => isRevokedByPasswordChange(issuedAtSeconds, revokedAt);

/**
 * The seam a password reset reaches live connections through.
 *
 * Transports REGISTER WITH THIS; it never reaches back into them by name. That
 * is what keeps the dependency pointing the right way — `TranslateModule`
 * already imports `AuthModule`, so the gateway can inject this, while
 * `AuthService` stays unable to name a gateway, a socket, or `ws`.
 *
 * Why this exists at all: revocation at the upgrade is not enough. The guard
 * returns true for every non-HTTP context, no frame re-authenticates, and a
 * socket has no maximum lifetime — so without this, someone holding a stolen
 * token keeps streaming the victim's audio and transcripts for the rest of the
 * token's remaining minutes, straight through the reset performed to stop them.
 * The socket is where the sensitive data actually is.
 */
@Injectable()
export class SessionTerminator {
  private readonly logger = new Logger(SessionTerminator.name);

  /**
   * A Set, so a transport that registers twice — a module re-initialised in a
   * test, say — does not get asked to close the same connections twice.
   */
  private readonly transports = new Set<TerminableTransport>();

  /**
   * Bound only in split identity, which holds no sockets: there a revoke has
   * to reach the processes that do. In the monolith every socket is local
   * and nothing is published.
   */
  constructor(
    @Optional()
    @Inject(REVOKE_PUBLISHER)
    private readonly publisher: RevokePublisherPort | null = null,
  ) {}

  register(transport: TerminableTransport): void {
    this.transports.add(transport);
  }

  /**
   * Ends every connection of this user opened before `revokedAt`: the local
   * ones now, and, in split identity, the other services' through a published
   * event. Returns how many closed HERE, for the log line at the call site; a
   * published revoke's count is logged by each consumer.
   *
   * Never throws, and never waits on the publish: the stamp that refuses the
   * old tokens is already written, and a failed publish is logged only.
   */
  terminate(userId: string, revokedAt: Date): number {
    const closed = this.closeLocal(userId, revokedAt);
    if (this.publisher) {
      this.publisher.publish(userId, revokedAt).then(
        () => this.logger.log(`revoke published for ${userId}`),
        (err: unknown) =>
          this.logger.error(
            `could not publish the revoke for ${userId}; other services' sockets opened before it stay open until they disconnect, though their token is refused everywhere else: ${
              err instanceof Error ? err.message : String(err)
            }`,
          ),
      );
    }
    return closed;
  }

  /**
   * Ends every live connection this user holds on this process opened before
   * `revokedAt`, across every registered transport. The revoke consumer calls
   * this, never `terminate`, so a delivered event is not published again.
   *
   * Failures are contained per transport: one throwing must not stop the others
   * from closing, and must not turn a completed password reset into a 500 — the
   * password has already changed by the time this runs, and reporting failure
   * would tell the user their reset did not work when it did.
   */
  closeLocal(userId: string, revokedAt: Date): number {
    let closed = 0;
    for (const transport of this.transports) {
      try {
        closed += transport.closeSessionsFor(userId, revokedAt);
      } catch (err) {
        this.logger.error(
          `a transport failed to close sessions: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
    return closed;
  }
}
