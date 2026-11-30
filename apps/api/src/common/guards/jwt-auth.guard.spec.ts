import { describe, expect, it, vi } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type {
  AuthAdapter,
  AuthClaims,
} from '../../modules/auth/interfaces/auth-adapter.interface';
import { JwtAuthGuard } from './jwt-auth.guard';

/** A guarded HTTP request carrying a bearer token, and the guard that sees it. */
function guardedRequest(claims: AuthClaims) {
  const req = {
    headers: { authorization: 'Bearer some.jwt.value' },
  } as unknown as Request;
  const context = {
    getType: () => 'http',
    getHandler: () => () => undefined,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  const reflector = { get: vi.fn().mockReturnValue(false) };
  const adapter: AuthAdapter = {
    verifyToken: vi.fn().mockResolvedValue(claims),
    getUser: vi.fn(),
  };
  const guard = new JwtAuthGuard(reflector as unknown as Reflector, adapter);
  return { req, context, guard };
}

describe('JwtAuthGuard', () => {
  it("records the token's primary sign-in time beside the user", async () => {
    const { req, context, guard } = guardedRequest({
      sub: 'user_1',
      auth_time: 1_700_000_000,
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(req.auth).toEqual({ userId: 'user_1', authTime: 1_700_000_000 });
  });

  it('lets a token without auth_time through, with no time recorded', async () => {
    // Every token minted before the claim existed, and every extension token.
    // They stay valid for everything; only the freshness gate refuses them.
    const { req, context, guard } = guardedRequest({ sub: 'user_1' });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(req.auth).toEqual({ userId: 'user_1' });
  });

  it('records nothing for a malformed auth_time rather than failing the request', async () => {
    const { req, context, guard } = guardedRequest({
      sub: 'user_1',
      auth_time: 'yesterday',
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(req.auth).toEqual({ userId: 'user_1' });
  });
});
