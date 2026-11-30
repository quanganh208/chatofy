/** Where split identity sends a revoke for the services that hold sockets. */
export const REVOKE_PUBLISHER = Symbol('REVOKE_PUBLISHER');

export interface RevokePublisherPort {
  publish(userId: string, revokedAt: Date): Promise<void>;
}
