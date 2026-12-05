/**
 * What to tell the user when an auth request fails — web's `auth-error-message.ts`
 * and its login form's two-way split, over the phone's own error types.
 *
 * Kept as pure functions over the error so every screen words a failure the
 * same way, and so they can be tested without a network.
 */

import type { MessageKey } from '@chatofy/i18n';
import { ZodError } from 'zod';
import { AuthRequestError } from '../clients/http-auth-client.ts';

export type AuthFlow = 'signUp' | 'forgotPassword' | 'verifyEmail' | 'resetPassword';

/** The wording for a flow that failed for a reason the user cannot act on. */
const GENERIC_FAILURE: Record<AuthFlow, MessageKey> = {
  signUp: 'web.auth.createFailed',
  forgotPassword: 'web.auth.sendResetFailed',
  verifyEmail: 'web.auth.verifyFailed',
  resetPassword: 'web.auth.resetFailed',
};

/**
 * The API answered something the contract does not describe: a body the shared
 * schema refuses, or one that is not JSON at all. The detail is not the reader's.
 */
function isContractError(err: unknown): boolean {
  return err instanceof ZodError || err instanceof SyntaxError;
}

export function authFlowFailure(flow: AuthFlow, err: unknown): MessageKey {
  if (err instanceof AuthRequestError) {
    if (err.status === 429) return 'common.auth.tooManyAttempts';
    // A mailed token the API refuses is expired, already used, or for a password
    // that has since changed. Asking again is the only way forward.
    if ((flow === 'verifyEmail' || flow === 'resetPassword') && err.status === 401) {
      return 'common.auth.linkExpired';
    }
    return GENERIC_FAILURE[flow];
  }
  if (isContractError(err)) return 'web.auth.unexpectedResponse';
  // The request timer aborts a hung API; a failed fetch is a TypeError.
  if (err instanceof Error && err.name === 'AbortError') return 'web.auth.tookTooLong';
  if (err instanceof TypeError) return 'web.auth.serverUnreachable';
  return GENERIC_FAILURE[flow];
}

/**
 * A refused sign-in, split the one way web's login form splits it: the API itself
 * faulted (a 5xx, or no answer at all), or it refused the credentials. Every refusal
 * — a wrong password, an unknown email, a throttle — reads the same, because a
 * per-reason message would tell a caller which addresses have accounts.
 */
export function signInFailure(err: unknown): MessageKey {
  if (err instanceof AuthRequestError && err.status < 500) return 'web.auth.credentialsRejected';
  return 'web.auth.signInServerFault';
}
