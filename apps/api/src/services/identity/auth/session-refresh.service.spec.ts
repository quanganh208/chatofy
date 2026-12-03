import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Mocked } from 'vitest';
import type { UsersService } from '../users/users.service';
import type { AuthAdapter } from '../../../libs/auth-guard/auth-adapter.interface';
import type {
  RefreshTokenStore,
  RotationResult,
} from './refresh/refresh-token.store';
import type { SessionTerminator } from '../../../libs/session-revocation/session-terminator';
import { ACCESS_TOKEN_TTL_SECONDS } from './auth.service';
import { SessionRefreshService } from './session-refresh.service';

const FAMILY_ISSUED_AT = 1_700_000_000;

/** The adapter's own signature, so the mock cannot drift from what it stands in for. */
type IssueToken = NonNullable<AuthAdapter['issueToken']>;

const rotated = (over: Partial<RotationResult> = {}): RotationResult => ({
  outcome: 'rotated',
  refreshToken: 'successor-token',
  userId: 'user_1',
  familyId: 'fam_1',
  familyIssuedAt: FAMILY_ISSUED_AT,
  authTime: null,
  ...over,
});

describe('SessionRefreshService', () => {
  let auth: Mocked<AuthAdapter>;
  /** Held separately so assertions never read the method off the mock object. */
  let issueToken: ReturnType<typeof vi.fn<IssueToken>>;
  let users: Mocked<
    Pick<UsersService, 'findAuthStateById' | 'revokeAllSessions'>
  >;
  let store: Mocked<
    Pick<RefreshTokenStore, 'rotate' | 'revokeFamily' | 'revokeByToken'>
  >;
  let terminator: Mocked<Pick<SessionTerminator, 'terminate'>>;
  let service: SessionRefreshService;

  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    issueToken = vi.fn<IssueToken>().mockResolvedValue('fresh.access.token');
    auth = {
      verifyToken: vi.fn(),
      getUser: vi.fn(),
      issueToken,
    };
    users = {
      findAuthStateById: vi.fn().mockResolvedValue({
        id: 'user_1',
        passwordChangedAt: null,
        sessionsRevokedAt: null,
      }),
      revokeAllSessions: vi.fn().mockResolvedValue(new Date()),
    };
    store = {
      rotate: vi.fn().mockResolvedValue(rotated()),
      revokeFamily: vi.fn().mockResolvedValue(true),
      revokeByToken: vi.fn().mockResolvedValue(true),
    };
    terminator = { terminate: vi.fn().mockReturnValue(2) };

    service = new SessionRefreshService(
      auth,
      users as unknown as UsersService,
      store as unknown as RefreshTokenStore,
      terminator as unknown as SessionTerminator,
    );
  });

  describe('a successful rotation', () => {
    it('returns the new pair, dated by the access-token lifetime', async () => {
      const before = Date.now();
      const token = await service.refresh('presented');

      expect(token.accessToken).toBe('fresh.access.token');
      expect(token.refreshToken).toBe('successor-token');
      const expiresAt = new Date(token.expiresAt).getTime();
      expect(expiresAt).toBeGreaterThanOrEqual(
        before + ACCESS_TOKEN_TTL_SECONDS * 1000,
      );
      expect(expiresAt).toBeLessThanOrEqual(
        Date.now() + ACCESS_TOKEN_TTL_SECONDS * 1000,
      );
    });

    it('mints an ordinary token when the family is in the past', async () => {
      await service.refresh('presented');
      expect(issueToken.mock.calls[0]).toEqual(['user_1', {}]);
    });

    it("keeps the family's primary sign-in time, never the renewal's", async () => {
      // A renewal proves a refresh token, not a password. Carrying `now` here
      // would let a script that keeps the web session alive approve an
      // extension forever.
      const signedInAt = Math.floor(Date.now() / 1000) - 3 * 24 * 60 * 60;
      store.rotate.mockResolvedValue(rotated({ authTime: signedInAt }));

      await service.refresh('presented');

      expect(issueToken.mock.calls[0]).toEqual([
        'user_1',
        { authTimeSeconds: signedInAt },
      ]);
    });

    it('mints no auth time for a family that has none', async () => {
      // An extension family, or one written before the field existed: the
      // renewal still succeeds, and its token stays stale for the gate.
      store.rotate.mockResolvedValue(rotated({ authTime: null }));

      await expect(service.refresh('presented')).resolves.toMatchObject({
        accessToken: 'fresh.access.token',
      });
      expect(issueToken.mock.calls[0]?.[1]).not.toHaveProperty(
        'authTimeSeconds',
      );
    });

    it('never mints a token older than its family', async () => {
      // A password change stamps the family it mints up to a second ahead of the
      // clock. A renewal inside that second must not hand back `iat = now`, which
      // the gate would refuse on its first use.
      // The clock is pinned: crossing a second boundary mid-test would make
      // the stamp "now" and the call carry no issuedAtSeconds.
      vi.useFakeTimers({
        now: new Date('2026-11-30T10:00:00.400Z'),
        toFake: ['Date'],
      });
      const ahead = Math.floor(Date.now() / 1000) + 1;
      store.rotate.mockResolvedValue(rotated({ familyIssuedAt: ahead }));

      const token = await service.refresh('presented');

      expect(issueToken.mock.calls[0]).toEqual([
        'user_1',
        { issuedAtSeconds: ahead },
      ]);
      expect(new Date(token.expiresAt).getTime()).toBe(
        (ahead + ACCESS_TOKEN_TTL_SECONDS) * 1000,
      );
    });

    it('never mints a token before a sessions-revoke stamp in its own second', async () => {
      // Reuse on another device stamps a second ahead of the clock. This
      // family survives it, and its renewal must not be dead on arrival.
      // The clock is pinned: crossing a second boundary mid-test would make
      // the stamp "now" and the call carry no issuedAtSeconds.
      vi.useFakeTimers({
        now: new Date('2026-11-30T10:00:00.400Z'),
        toFake: ['Date'],
      });
      const stamp = Math.floor(Date.now() / 1000) + 1;
      users.findAuthStateById.mockResolvedValue({
        id: 'user_1',
        passwordChangedAt: null,
        sessionsRevokedAt: new Date(stamp * 1000),
      });

      await service.refresh('presented');

      expect(issueToken.mock.calls[0]).toEqual([
        'user_1',
        { issuedAtSeconds: stamp },
      ]);
    });

    it('is not refused by a sessions-revoke stamp: only the reused family dies', async () => {
      users.findAuthStateById.mockResolvedValue({
        id: 'user_1',
        passwordChangedAt: null,
        sessionsRevokedAt: new Date((FAMILY_ISSUED_AT + 100) * 1000),
      });

      await expect(service.refresh('presented')).resolves.toMatchObject({
        accessToken: 'fresh.access.token',
      });
      expect(store.revokeFamily).not.toHaveBeenCalled();
    });

    it('returns no profile, so a renewal cannot overwrite an edited one', async () => {
      const token = await service.refresh('presented');
      expect(token).not.toHaveProperty('user');
    });

    it.each(['grace', 'recovered'] as const)(
      'treats %s as a success and closes nobody',
      async (outcome) => {
        // `grace` is a racing tab, `recovered` is a response the browser never
        // received. Reading either as theft is the mass logout this design
        // exists to prevent.
        store.rotate.mockResolvedValue(rotated({ outcome }));

        await expect(service.refresh('presented')).resolves.toMatchObject({
          accessToken: 'fresh.access.token',
        });
        expect(terminator.terminate).not.toHaveBeenCalled();
        expect(store.revokeFamily).not.toHaveBeenCalled();
      },
    );
  });

  describe('the password-change gate', () => {
    // NON-NEGOTIABLE. A refresh token is opaque and carries no `iat`, so
    // `JwtAuthAdapter` cannot see it. Without this gate a family issued before
    // a reset mints a NEW access token with a fresh `iat` and resurrects the
    // session the reset existed to kill — with every other test still green.

    it('refuses a family issued inside the reset second, and kills it', async () => {
      // The writer CEILS, so a reset at ...000.3 records ...001; a family
      // stamped ...000 is inside that second and must not survive.
      users.findAuthStateById.mockResolvedValue({
        id: 'user_1',
        passwordChangedAt: new Date((FAMILY_ISSUED_AT + 1) * 1000),
        sessionsRevokedAt: null,
      });

      await expect(service.refresh('presented')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      // The family, not just this leaf: every sibling then fails its own next
      // use, which is revocation without an N-key delete.
      expect(store.revokeFamily).toHaveBeenCalledWith('fam_1');
    });

    it('accepts a family issued in the second after the reset', async () => {
      users.findAuthStateById.mockResolvedValue({
        id: 'user_1',
        passwordChangedAt: new Date(FAMILY_ISSUED_AT * 1000),
        sessionsRevokedAt: null,
      });

      await expect(service.refresh('presented')).resolves.toMatchObject({
        accessToken: 'fresh.access.token',
      });
      expect(store.revokeFamily).not.toHaveBeenCalled();
    });

    it('refuses a deleted user and kills the family', async () => {
      users.findAuthStateById.mockResolvedValue(null);

      await expect(service.refresh('presented')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(store.revokeFamily).toHaveBeenCalledWith('fam_1');
      expect(issueToken).not.toHaveBeenCalled();
    });

    it('propagates a thrown Postgres read as a fault, NOT as 401', async () => {
      // A 401 here would sign out every active user over a thirty-second blip,
      // and they could not sign back in, because login needs the same database.
      users.findAuthStateById.mockRejectedValue(new Error('connection reset'));

      await expect(service.refresh('presented')).rejects.toThrow(
        'connection reset',
      );
      await expect(service.refresh('presented')).rejects.not.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });

  describe('terminal verdicts', () => {
    it.each(['notfound', 'expired', 'revoked', 'orphaned'] as const)(
      'answers 401 for %s and mints nothing',
      async (outcome) => {
        store.rotate.mockResolvedValue({ outcome });

        await expect(service.refresh('presented')).rejects.toBeInstanceOf(
          UnauthorizedException,
        );
        expect(issueToken).not.toHaveBeenCalled();
      },
    );

    it('leaves the family and every socket alone for an orphaned token', async () => {
      // The whole point of splitting this verdict off `reuse`. The server cannot
      // tell a lost successor from one the browser is holding, so an ordinary
      // late duplicate refresh must not drop that user's meeting on every
      // device and log a theft that never happened.
      store.rotate.mockResolvedValue({ outcome: 'orphaned' });

      await expect(service.refresh('presented')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(terminator.terminate).not.toHaveBeenCalled();
      expect(store.revokeFamily).not.toHaveBeenCalled();
    });

    it('closes that user`s live sockets on detected reuse', async () => {
      // Revoking the family while leaving the thief's socket streaming the
      // victim's audio is incomplete revocation.
      store.rotate.mockResolvedValue({ outcome: 'reuse', userId: 'user_1' });

      await expect(service.refresh('presented')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(terminator.terminate).toHaveBeenCalledWith(
        'user_1',
        expect.any(Date),
      );
    });

    it('stamps the sessions revoke on reuse BEFORE it closes the sockets', async () => {
      // The other order lets a closed socket redial with the token it held
      // and pass the upgrade before the stamp exists.
      store.rotate.mockResolvedValue({ outcome: 'reuse', userId: 'user_1' });
      const order: string[] = [];
      users.revokeAllSessions.mockImplementation(() => {
        order.push('stamp');
        return Promise.resolve(new Date());
      });
      terminator.terminate.mockImplementation(() => {
        order.push('close');
        return 1;
      });

      await expect(service.refresh('presented')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(order).toEqual(['stamp', 'close']);
      const at = users.revokeAllSessions.mock.calls[0]![1];
      expect(at.getTime() % 1000).toBe(0);
      expect(at.getTime()).toBeGreaterThanOrEqual(Date.now() - 1000);
    });

    it('closes the sockets up to the stamp actually stored, not the one it asked for', async () => {
      // A second reuse inside the same second is stored one second later.
      store.rotate.mockResolvedValue({ outcome: 'reuse', userId: 'user_1' });
      const stored = new Date(Math.ceil(Date.now() / 1000) * 1000 + 5000);
      users.revokeAllSessions.mockResolvedValue(stored);

      await expect(service.refresh('presented')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(terminator.terminate).toHaveBeenCalledWith('user_1', stored);
    });

    it('still closes the sockets and refuses when the stamp cannot be written', async () => {
      store.rotate.mockResolvedValue({ outcome: 'reuse', userId: 'user_1' });
      users.revokeAllSessions.mockRejectedValue(new Error('db down'));

      await expect(service.refresh('presented')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      // Up to the stamp it tried to write, so local sockets still close.
      const [userId, at] = terminator.terminate.mock.calls[0]!;
      expect(userId).toBe('user_1');
      expect(at.getTime() % 1000).toBe(0);
    });

    it('writes no stamp for an orphaned token', async () => {
      store.rotate.mockResolvedValue({ outcome: 'orphaned' });
      await expect(service.refresh('presented')).rejects.toThrow();
      expect(users.revokeAllSessions).not.toHaveBeenCalled();
    });

    it('does not read the user row on a terminal verdict', async () => {
      store.rotate.mockResolvedValue({ outcome: 'notfound' });
      await expect(service.refresh('presented')).rejects.toThrow();
      expect(users.findAuthStateById).not.toHaveBeenCalled();
    });
  });

  describe('an unreachable token store', () => {
    it('answers 503 — not 401, and not a bare 500', async () => {
      // 401 would be read by every client as proof the session is dead; a raw
      // node-redis error would render as 500 through the exceptions filter,
      // which says "your request broke something" rather than "try again".
      store.rotate.mockRejectedValue(new Error('The client is closed'));

      await expect(service.refresh('presented')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('signs nobody out when it cannot reach the store', async () => {
      store.rotate.mockRejectedValue(new Error('The client is closed'));
      await expect(service.refresh('presented')).rejects.toThrow();
      expect(terminator.terminate).not.toHaveBeenCalled();
    });
  });

  describe('revoke', () => {
    it('ends the family the token belongs to', async () => {
      await service.revoke('a-token');
      expect(store.revokeByToken).toHaveBeenCalledWith('a-token');
    });

    it('does not close other devices` sockets', async () => {
      // The difference between a voluntary sign-out and detected theft.
      await service.revoke('a-token');
      expect(terminator.terminate).not.toHaveBeenCalled();
    });

    it('succeeds even when the store is unreachable', async () => {
      // Someone leaving must never be blocked by a failure they cannot act on;
      // the client clears its own state regardless.
      store.revokeByToken.mockRejectedValue(new Error('The client is closed'));
      await expect(service.revoke('a-token')).resolves.toBeUndefined();
    });

    it('succeeds for a token it has never seen', async () => {
      // Answering differently would make this an oracle for "is this token
      // still live".
      store.revokeByToken.mockResolvedValue(false);
      await expect(service.revoke('unknown')).resolves.toBeUndefined();
    });
  });
});
