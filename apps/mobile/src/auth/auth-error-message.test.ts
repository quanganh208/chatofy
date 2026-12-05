import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AuthRequestError } from '../clients/http-auth-client.ts';
import { ZodError } from 'zod';
import { authFlowFailure, signInFailure } from './auth-error-message.ts';

describe('authFlowFailure', () => {
  it('asks the user to wait on a throttle, in every flow', () => {
    for (const flow of ['signUp', 'forgotPassword', 'verifyEmail', 'resetPassword'] as const) {
      assert.equal(
        authFlowFailure(flow, new AuthRequestError('/x', 429)),
        'common.auth.tooManyAttempts',
      );
    }
  });

  it('reads a refused mailed token as an expired link', () => {
    assert.equal(
      authFlowFailure('verifyEmail', new AuthRequestError('/auth/verify-email', 401)),
      'common.auth.linkExpired',
    );
    assert.equal(
      authFlowFailure('resetPassword', new AuthRequestError('/auth/reset-password', 401)),
      'common.auth.linkExpired',
    );
  });

  it('does not call a refused sign-up or reset request an expired link', () => {
    assert.equal(
      authFlowFailure('signUp', new AuthRequestError('/x', 401)),
      'web.auth.createFailed',
    );
    assert.equal(
      authFlowFailure('forgotPassword', new AuthRequestError('/x', 500)),
      'web.auth.sendResetFailed',
    );
  });

  it('separates a timeout and an unreachable server from a refusal', () => {
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    assert.equal(authFlowFailure('signUp', abort), 'web.auth.tookTooLong');
    assert.equal(
      authFlowFailure('signUp', new TypeError('Network request failed')),
      'web.auth.serverUnreachable',
    );
    assert.equal(authFlowFailure('resetPassword', 'boom'), 'web.auth.resetFailed');
  });

  it('words a body the contract refuses as an unexpected response', () => {
    assert.equal(authFlowFailure('signUp', new ZodError([])), 'web.auth.unexpectedResponse');
    assert.equal(
      authFlowFailure('verifyEmail', new SyntaxError('Unexpected token')),
      'web.auth.unexpectedResponse',
    );
  });
});

describe('signInFailure', () => {
  it('reads every refusal, a throttle included, as credentials that do not match', () => {
    for (const status of [400, 401, 429]) {
      assert.equal(
        signInFailure(new AuthRequestError('/auth/login', status)),
        'web.auth.credentialsRejected',
      );
    }
  });

  it('never calls a server fault or a dropped connection a wrong password', () => {
    assert.equal(
      signInFailure(new AuthRequestError('/auth/login', 503)),
      'web.auth.signInServerFault',
    );
    assert.equal(
      signInFailure(new TypeError('Network request failed')),
      'web.auth.signInServerFault',
    );
  });
});
