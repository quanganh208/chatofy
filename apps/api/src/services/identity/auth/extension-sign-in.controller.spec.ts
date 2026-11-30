import { describe, expect, it, vi } from 'vitest';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { ZodValidationException, ZodValidationPipe } from 'nestjs-zod';
import { IS_PUBLIC_KEY } from '../../../libs/auth-guard/public.decorator';
import {
  ExtensionCodeRequestDto,
  ExtensionTokenRequestDto,
} from './dto/auth.dto';
import { ExtensionSignInController } from './extension-sign-in.controller';
import type { ExtensionSignInService } from './extension-sign-in.service';
import { UserThrottlerGuard } from '../../../libs/auth-guard/user-throttler.guard';

const B64 = 'A'.repeat(42) + '_';

/** The global pipe, as it runs on a body before the controller does. */
function refusal(
  metatype: typeof ExtensionCodeRequestDto | typeof ExtensionTokenRequestDto,
  body: unknown,
): unknown {
  try {
    new ZodValidationPipe().transform(body, { type: 'body', metatype });
  } catch (err) {
    return err;
  }
  return undefined;
}

/**
 * A route handler read through its descriptor: it is the metadata's key here,
 * never called, so taking it off the prototype unbound is the point.
 */
const handler = (name: 'issueCode' | 'redeem'): object =>
  Object.getOwnPropertyDescriptor(ExtensionSignInController.prototype, name)
    ?.value as object;

describe('ExtensionSignInController', () => {
  it('binds the code to the caller from the verified token', async () => {
    const issueCode = vi.fn().mockResolvedValue({ code: 'c', expiresAt: 'e' });
    const controller = new ExtensionSignInController({
      issueCode,
    } as unknown as ExtensionSignInService);
    const req = {
      auth: { userId: 'user_1', authTime: 1_700_000_000 },
    } as unknown as Request;

    await controller.issueCode(req, { codeChallenge: B64 });
    expect(issueCode).toHaveBeenCalledWith('user_1', 1_700_000_000, B64);
  });

  it('passes a missing auth time through as undefined, for the gate to refuse', async () => {
    const issueCode = vi.fn().mockResolvedValue({ code: 'c', expiresAt: 'e' });
    const controller = new ExtensionSignInController({
      issueCode,
    } as unknown as ExtensionSignInService);
    const req = { auth: { userId: 'user_1' } } as unknown as Request;

    await controller.issueCode(req, { codeChallenge: B64 });
    expect(issueCode).toHaveBeenCalledWith('user_1', undefined, B64);
  });

  it('passes the code and verifier through to redemption', async () => {
    const redeem = vi.fn().mockResolvedValue({});
    const controller = new ExtensionSignInController({
      redeem,
    } as unknown as ExtensionSignInService);

    await controller.redeem({ code: B64, codeVerifier: B64 });
    expect(redeem).toHaveBeenCalledWith(B64, B64);
  });

  it('guards the code route and leaves only the token route public', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler('issueCode'))).toBe(
      undefined,
    );
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler('redeem'))).toBe(true);
  });

  it('throttles code per user and token per address', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, handler('issueCode'))).toEqual([
      UserThrottlerGuard,
    ]);
    expect(Reflect.getMetadata(GUARDS_METADATA, handler('redeem'))).toEqual([
      ThrottlerGuard,
    ]);
  });

  it('accepts well-formed bodies', () => {
    expect(
      refusal(ExtensionCodeRequestDto, { codeChallenge: B64 }),
    ).toBeUndefined();
    expect(
      refusal(ExtensionTokenRequestDto, { code: B64, codeVerifier: B64 }),
    ).toBeUndefined();
  });

  it.each([
    ['a missing challenge', {}],
    ['a challenge one character short', { codeChallenge: B64.slice(1) }],
    ['a padded challenge', { codeChallenge: B64.slice(1) + '=' }],
    ['a challenge in the +/ alphabet', { codeChallenge: B64.slice(1) + '+' }],
    ['a non-string challenge', { codeChallenge: 43 }],
  ])('refuses a code request with %s', (_label, body) => {
    expect(refusal(ExtensionCodeRequestDto, body)).toBeInstanceOf(
      ZodValidationException,
    );
  });

  it.each([
    ['a missing verifier', { code: B64 }],
    ['a missing code', { codeVerifier: B64 }],
    ['an oversized code', { code: B64 + 'A', codeVerifier: B64 }],
    ['a verifier with spaces', { code: B64, codeVerifier: ' '.repeat(43) }],
  ])('refuses a token request with %s', (_label, body) => {
    expect(refusal(ExtensionTokenRequestDto, body)).toBeInstanceOf(
      ZodValidationException,
    );
  });
});
