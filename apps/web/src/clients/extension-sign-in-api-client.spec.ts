import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '@chatofy/api-client';

/**
 * `POST /auth/extension/code` through the real `authedFetch`, with only the session
 * and the renewal machinery stubbed. What it pins: the API's "sign in again" answer
 * reaches the Connect page as a 403 it can recognise, and the client does NOT treat
 * it as a dead session — no forced renewal, no sign-out, no second request.
 */
const getSession = vi.fn<() => Promise<{ accessToken?: string } | null>>();
const signOut = vi.fn<(...args: unknown[]) => Promise<void>>();
const recoverFromUnauthorized = vi.fn<(...args: unknown[]) => Promise<string>>();
const refetchSessionForcingRenewal = vi.fn<(...args: unknown[]) => Promise<unknown>>();

vi.mock('next-auth/react', () => ({
  getSession: () => getSession(),
  signOut: (...args: unknown[]) => signOut(...args),
}));
vi.mock('@/lib/session-recovery', () => ({
  recoverFromUnauthorized: (...args: unknown[]) => recoverFromUnauthorized(...args),
}));
vi.mock('@/lib/session-refetch', () => ({
  refetchSessionForcingRenewal: (...args: unknown[]) => refetchSessionForcingRenewal(...args),
}));

const { createExtensionSignInCode } = await import('./extension-sign-in-api-client');
const { isReauthRequired } = await import('@/lib/extension-sign-in');

const CHALLENGE = 'c'.repeat(43);

function answer(status: number, body: unknown) {
  const fetchMock = vi.fn(() =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  getSession.mockReset().mockResolvedValue({ accessToken: 'live.access.token' });
  signOut.mockReset();
  recoverFromUnauthorized.mockReset();
  refetchSessionForcingRenewal.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createExtensionSignInCode', () => {
  it('surfaces REAUTH_REQUIRED as a 403 without renewing or signing out', async () => {
    const fetchMock = answer(403, {
      success: false,
      error: { code: 'REAUTH_REQUIRED', message: 'Confirm your password' },
      meta: { requestId: 'r', timestamp: new Date().toISOString() },
    });

    const err: unknown = await createExtensionSignInCode(CHALLENGE).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiClientError);
    expect(isReauthRequired(err)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(recoverFromUnauthorized).not.toHaveBeenCalled();
    expect(refetchSessionForcingRenewal).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('does not read an ordinary 403 as a request to sign in again', async () => {
    answer(403, {
      success: false,
      error: { code: 'FORBIDDEN', message: 'no' },
      meta: { requestId: 'r', timestamp: new Date().toISOString() },
    });

    const err: unknown = await createExtensionSignInCode(CHALLENGE).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiClientError);
    expect(isReauthRequired(err)).toBe(false);
  });
});
