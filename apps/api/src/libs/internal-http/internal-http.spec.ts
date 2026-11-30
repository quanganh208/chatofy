import { describe, expect, it, vi } from 'vitest';

import {
  judgeInternalRequest,
  acceptedInternalTokens,
} from './internal-credentials';
import {
  canonicalPath,
  createInternalPathMiddleware,
} from './internal-path.middleware';
import {
  internalRequest,
  InternalTransportError,
  requiredServiceUrl,
} from './internal-fetch';

const TOKEN = 'w'.repeat(40);
const OTHER = 'r'.repeat(40);
const tokens = acceptedInternalTokens({
  INTERNAL_TOKEN_WORKSPACE: TOKEN,
  INTERNAL_TOKEN_REALTIME_TRANSLATE: OTHER,
  INTERNAL_TOKEN_CONFERENCE: 'too-short',
});

describe('judgeInternalRequest', () => {
  const lookup = '/internal/identity/users/lookup';

  it('lets in a known caller with its own token on a route that allows it', () => {
    expect(judgeInternalRequest(lookup, 'workspace', TOKEN, tokens)).toBe(
      'allowed',
    );
  });

  it('refuses a caller outside the route allowlist even with a valid token', () => {
    expect(
      judgeInternalRequest(lookup, 'realtime-translate', OTHER, tokens),
    ).toBe('forbidden');
  });

  it('treats a missing, empty, foreign or unknown credential as unauthenticated', () => {
    expect(judgeInternalRequest(lookup, undefined, TOKEN, tokens)).toBe(
      'unauthenticated',
    );
    expect(judgeInternalRequest(lookup, 'workspace', '', tokens)).toBe(
      'unauthenticated',
    );
    expect(judgeInternalRequest(lookup, 'workspace', OTHER, tokens)).toBe(
      'unauthenticated',
    );
    expect(judgeInternalRequest(lookup, 'identity', TOKEN, tokens)).toBe(
      'unauthenticated',
    );
    expect(judgeInternalRequest(lookup, ['workspace'], TOKEN, tokens)).toBe(
      'unauthenticated',
    );
  });

  it('ignores a configured token shorter than the minimum', () => {
    expect(
      judgeInternalRequest(
        '/internal/identity/jwks',
        'conference',
        'too-short',
        tokens,
      ),
    ).toBe('unauthenticated');
  });

  it('forbids a path no route covers', () => {
    expect(
      judgeInternalRequest('/internal/nothing', 'workspace', TOKEN, tokens),
    ).toBe('forbidden');
  });
});

describe('canonicalPath', () => {
  it.each([
    ['/Internal/identity/jwks', '/internal/identity/jwks'],
    ['/INTERNAL/identity/jwks', '/internal/identity/jwks'],
    ['/%2Finternal/identity/jwks', '/internal/identity/jwks'],
    ['/%252Finternal/identity/jwks', '/internal/identity/jwks'],
    ['//internal/identity/jwks?x=1', '/internal/identity/jwks'],
    ['http://host/Internal/identity/jwks', '/internal/identity/jwks'],
  ])('reads %s as %s', (raw, canonical) => {
    expect(canonicalPath(raw)).toBe(canonical);
  });
});

describe('the /internal path gate', () => {
  const gate = createInternalPathMiddleware(tokens);
  const run = (url: string, headers: Record<string, string> = {}) => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();
    gate({ originalUrl: url, url, headers } as never, res as never, next);
    return {
      status: res.status.mock.calls[0]?.[0] as number | undefined,
      passed: next.mock.calls.length === 1,
    };
  };
  const good = { 'x-internal-caller': 'workspace', 'x-internal-token': TOKEN };

  it('passes every non-internal path untouched', () => {
    expect(run('/auth/me')).toEqual({ status: undefined, passed: true });
  });

  it('passes a canonical internal path with a valid token', () => {
    expect(run('/internal/identity/users/lookup', good).passed).toBe(true);
  });

  it.each([
    '/internal/identity/jwks',
    '/Internal/identity/jwks',
    '/INTERNAL/identity/jwks',
    '/%2Finternal/identity/jwks',
  ])('answers 404 to %s without a token', (path) => {
    expect(run(path)).toEqual({ status: 404, passed: false });
  });

  it('answers 404 to an absolute-form target even with a valid token', () => {
    expect(run('http://host/internal/identity/users/lookup', good)).toEqual({
      status: 404,
      passed: false,
    });
  });

  it('answers 404 to a target it cannot read as a URL', () => {
    expect(run('*')).toEqual({ status: 404, passed: false });
  });

  it('answers 404 to a non-canonical spelling even with a valid token', () => {
    expect(run('/Internal/identity/users/lookup', good)).toEqual({
      status: 404,
      passed: false,
    });
  });
});

describe('internalRequest', () => {
  const identity = { caller: 'workspace' as const, token: TOKEN };
  const refused = Object.assign(new TypeError('fetch failed'), {
    cause: { code: 'ECONNREFUSED' },
  });

  it('retries once when the connection was never made, then answers', async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(refused)
      .mockResolvedValueOnce(new Response('{"data":1}', { status: 200 }));
    const res = await internalRequest(
      { baseUrl: 'http://id', identity, timeoutMs: 100, fetchImpl },
      'GET',
      '/internal/x',
    );
    expect(res).toEqual({ status: 200, body: { data: 1 } });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('never resends a request that may have reached the server', async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValue(new DOMException('timed out', 'TimeoutError'));
    await expect(
      internalRequest(
        { baseUrl: 'http://id', identity, timeoutMs: 100, fetchImpl },
        'GET',
        '/internal/x',
      ),
    ).rejects.toBeInstanceOf(InternalTransportError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('reports an answer cut off mid-body as a transport error, without resending', async () => {
    const broken = {
      status: 200,
      text: () => Promise.reject(new DOMException('timed out', 'TimeoutError')),
    } as unknown as Response;
    const fetchImpl = vi.fn().mockResolvedValue(broken);
    await expect(
      internalRequest(
        { baseUrl: 'http://id', identity, timeoutMs: 100, fetchImpl },
        'GET',
        '/internal/x',
      ),
    ).rejects.toBeInstanceOf(InternalTransportError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('refuses a missing or non-http service URL at boot', () => {
    expect(() => requiredServiceUrl('U', {})).toThrow(/U must be/);
    expect(() => requiredServiceUrl('U', { U: 'billing:3000' })).toThrow();
    expect(requiredServiceUrl('U', { U: 'http://billing:3000' })).toBe(
      'http://billing:3000',
    );
  });

  it('sends the caller and its token', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    await internalRequest(
      { baseUrl: 'http://id', identity, timeoutMs: 100, fetchImpl },
      'POST',
      '/internal/x',
      { a: 1 },
    );
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    expect(init.headers).toMatchObject({
      'x-internal-caller': 'workspace',
      'x-internal-token': TOKEN,
    });
    expect(init.body).toBe('{"a":1}');
  });
});
