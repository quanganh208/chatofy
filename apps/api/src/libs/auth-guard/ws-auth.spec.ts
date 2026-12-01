import { describe, expect, it, vi } from 'vitest';
import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { WS_SUBPROTOCOL } from '@chatofy/types';
import {
  closeCodeForFailedRecheck,
  createVerifyClient,
  handleProtocols,
  verifiedUserId,
} from './ws-auth';

function infoWith(header?: string | string[]) {
  return { req: { headers: { 'sec-websocket-protocol': header } } } as never;
}

/** Runs the verifier and resolves with the arguments it passed to `cb`. */
function run(
  verify: (token: string) => Promise<{ sub: string }>,
  header?: string | string[],
): Promise<[boolean, number?]> {
  return new Promise((resolve) => {
    createVerifyClient(verify)(infoWith(header), (ok, code) =>
      resolve([ok, code]),
    );
  });
}

describe('verifyClient', () => {
  const accepts = vi.fn().mockResolvedValue({ sub: 'user_1' });

  it('accepts a well-formed offer whose token verifies', async () => {
    await expect(
      run(accepts, `${WS_SUBPROTOCOL}, good.token`),
    ).resolves.toEqual([true, undefined]);
    expect(accepts).toHaveBeenCalledWith('good.token');
  });

  it('stamps the verified subject onto the upgrade request', async () => {
    // `ws` passes this same request object to the `connection` event, so the
    // socket and its owner arrive together and cannot be mismatched — which is
    // what lets a password reset close exactly that user's sockets.
    const info = infoWith(`${WS_SUBPROTOCOL}, good.token`) as {
      req: unknown;
    };
    await new Promise<void>((resolve) => {
      createVerifyClient(accepts)(info as never, () => resolve());
    });
    expect(verifiedUserId(info.req)).toBe('user_1');
  });

  it('leaves no subject on a request whose token was refused', async () => {
    const info = infoWith(`${WS_SUBPROTOCOL}, bad.token`) as { req: unknown };
    await new Promise<void>((resolve) => {
      createVerifyClient(() => Promise.reject(new Error('nope')))(
        info as never,
        () => resolve(),
      );
    });
    expect(verifiedUserId(info.req)).toBeUndefined();
  });

  it('refuses a connection offering no subprotocol at all', async () => {
    await expect(run(accepts, undefined)).resolves.toEqual([false, 401]);
  });

  it('refuses an offer carrying the name but no token', async () => {
    await expect(run(accepts, WS_SUBPROTOCOL)).resolves.toEqual([false, 401]);
  });

  it('refuses an offer whose first entry is some other protocol', async () => {
    await expect(run(accepts, `graphql-ws, a.token`)).resolves.toEqual([
      false,
      401,
    ]);
  });

  it('refuses a token the verifier rejects', async () => {
    const rejects = vi
      .fn()
      .mockRejectedValue(new UnauthorizedException('Invalid token'));
    await expect(run(rejects, `${WS_SUBPROTOCOL}, bad.token`)).resolves.toEqual(
      [false, 401],
    );
  });

  it.each([
    ['identity unavailable', new ServiceUnavailableException('identity down')],
    ['the revocation read failing', new Error('connection refused')],
  ])('answers 503, not 401, when %s', async (_label, err) => {
    const fails = vi.fn().mockRejectedValue(err);
    await expect(run(fails, `${WS_SUBPROTOCOL}, a.token`)).resolves.toEqual([
      false,
      503,
    ]);
  });

  it('logs why the check could not run, down the cause chain, without the token', async () => {
    const timeout = new DOMException(
      'The operation was aborted due to timeout',
      'TimeoutError',
    );
    const transport = new Error('GET /internal/x failed: TimeoutError', {
      cause: timeout,
    });
    const err = new ServiceUnavailableException('Identity is unavailable', {
      cause: transport,
    });
    const warn = vi.fn();
    await new Promise<void>((resolve) => {
      createVerifyClient(() => Promise.reject(err), { warn } as never)(
        infoWith(`${WS_SUBPROTOCOL}, secret.token.value`),
        () => resolve(),
      );
    });
    const line = String(warn.mock.calls[0]?.[0]);
    expect(line).toContain('Identity is unavailable');
    expect(line).toContain('GET /internal/x failed');
    expect(line).toContain('TimeoutError: The operation was aborted');
    expect(line).not.toContain('secret.token.value');
  });

  it('does not let a REJECTED verify escape as a floating rejection', async () => {
    // The failure this guards against kills the process: Node 24 defaults to
    // --unhandled-rejections=throw, so a verifier rejection that is not handled
    // inside the callback would take the API down on an unauthenticated request.
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const rejects = () => Promise.reject(new Error('Invalid token'));
    await run(rejects, `${WS_SUBPROTOCOL}, bad.token`);
    await new Promise((r) => setImmediate(r));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it('reads a header node split into several values', async () => {
    await expect(run(accepts, [WS_SUBPROTOCOL, 'good.token'])).resolves.toEqual(
      [true, undefined],
    );
  });
});

describe('handleProtocols', () => {
  it('selects the name, never the token', () => {
    // A server that selects nothing gets a handshake that succeeds and a browser
    // that closes the connection an instant later.
    expect(handleProtocols()).toBe(WS_SUBPROTOCOL);
  });
});

describe('closeCodeForFailedRecheck', () => {
  it('closes a revoked socket with 1008, which clients do not retry', () => {
    expect(closeCodeForFailedRecheck(new UnauthorizedException())).toBe(1008);
  });

  it('closes with 1013 when the check could not run, which clients retry', () => {
    expect(closeCodeForFailedRecheck(new ServiceUnavailableException())).toBe(
      1013,
    );
    expect(closeCodeForFailedRecheck(new Error('db down'))).toBe(1013);
  });
});
