/**
 * The API half of signing the extension in through the website.
 *
 * Called from the browser through {@link authedFetch} rather than from a server
 * action: the access token is a fifteen-minute credential, and only the client path
 * renews it on a 401 (`recoverFromUnauthorized`). A server action reads the session
 * on the RSC path, where `auth.ts` refuses to rotate because the new cookie could not
 * be written — so a Connect pressed after a quarter of an hour on the page would fail
 * for no reason the reader could act on.
 */
import { extensionCodeSchema, type ExtensionCode, type ExtensionCodeRequest } from '@chatofy/types';
import { authedFetch } from './api-client';

/**
 * Mint a one-time code for the signed-in account, bound to the extension's
 * challenge. The code is single-use and valid for about a minute.
 */
export function createExtensionSignInCode(codeChallenge: string): Promise<ExtensionCode> {
  const body: ExtensionCodeRequest = { codeChallenge };
  return authedFetch('/auth/extension/code', extensionCodeSchema, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}
