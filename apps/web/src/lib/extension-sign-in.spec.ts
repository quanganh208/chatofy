import { describe, expect, it, vi } from 'vitest';
import {
  connectReturnPath,
  deliverCodeToExtension,
  EXTENSION_ID,
  isCodeChallenge,
  loginReturningTo,
  type ExternalRuntime,
} from './extension-sign-in';
import { sameOriginPath } from './same-origin-path';

/**
 * Handing the code to the extension, and the two checks around it: which challenges
 * the page accepts, and that the sign-in detour comes back to the same page.
 */

const CHALLENGE = 'A'.repeat(21) + '-_' + 'z09'.repeat(6) + 'Q'.repeat(2);

/** A `chrome.runtime` whose `sendMessage` answers with `reply`, optionally setting `lastError`. */
function runtimeAnswering(reply: unknown, lastError?: { message: string }): ExternalRuntime {
  const runtime: ExternalRuntime = {
    sendMessage: vi.fn((_id: string, _message: unknown, callback: (reply: unknown) => void) => {
      runtime.lastError = lastError;
      callback(reply);
      runtime.lastError = undefined;
    }),
  };
  return runtime;
}

describe('isCodeChallenge', () => {
  it('accepts a 43-character base64url value', () => {
    expect(CHALLENGE).toHaveLength(43);
    expect(isCodeChallenge(CHALLENGE)).toBe(true);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['one short', 'a'.repeat(42)],
    ['one long', 'a'.repeat(44)],
    ['padded base64', 'a'.repeat(42) + '='],
    ['standard base64 alphabet', 'a'.repeat(42) + '+'],
    ['a slash', 'a'.repeat(42) + '/'],
  ])('refuses %s', (_label, value) => {
    expect(isCodeChallenge(value)).toBe(false);
  });
});

describe('the sign-in detour', () => {
  it('returns to this page with the same challenge, through the same-origin clamp', () => {
    const login = new URL(loginReturningTo(CHALLENGE), 'https://chatofy.example');
    expect(login.pathname).toBe('/login');
    const next = login.searchParams.get('next');
    // `/login`'s form and Google button both pass `next` through this clamp; it must
    // reach them unchanged or the visitor lands on /translate instead of here.
    expect(sameOriginPath(next)).toBe(connectReturnPath(CHALLENGE));
    expect(next).toBe(`/extension/connect?challenge=${CHALLENGE}`);
  });
});

describe('deliverCodeToExtension', () => {
  it('sends the code to the extension id with the message type it listens for', async () => {
    const runtime = runtimeAnswering({ ok: true });
    await expect(deliverCodeToExtension('the-code', runtime)).resolves.toBe('connected');
    expect(runtime.sendMessage).toHaveBeenCalledWith(
      EXTENSION_ID,
      { type: 'chatofy:web-sign-in', code: 'the-code' },
      expect.any(Function),
    );
  });

  it.each(['expired', 'failed'] as const)(
    'passes the extension refusal "%s" through',
    async (reason) => {
      await expect(
        deliverCodeToExtension('c', runtimeAnswering({ ok: false, reason })),
      ).resolves.toBe(reason);
    },
  );

  it('is unreachable without chrome.runtime', async () => {
    await expect(deliverCodeToExtension('c', undefined)).resolves.toBe('unreachable');
    await expect(deliverCodeToExtension('c', {})).resolves.toBe('unreachable');
  });

  it('is unreachable when Chrome sets lastError', async () => {
    const runtime = runtimeAnswering(undefined, {
      message: 'Could not establish connection. Receiving end does not exist.',
    });
    await expect(deliverCodeToExtension('c', runtime)).resolves.toBe('unreachable');
  });

  it.each([
    ['no reply', undefined],
    ['a reply of the wrong shape', { ok: 'yes' }],
    ['an unknown reason', { ok: false, reason: 'banned' }],
  ])('is unreachable on %s', async (_label, reply) => {
    await expect(deliverCodeToExtension('c', runtimeAnswering(reply))).resolves.toBe('unreachable');
  });

  it('is unreachable when sendMessage throws', async () => {
    const runtime: ExternalRuntime = {
      sendMessage: () => {
        throw new TypeError('Error in invocation of runtime.sendMessage');
      },
    };
    await expect(deliverCodeToExtension('c', runtime)).resolves.toBe('unreachable');
  });
});
