import type { AuthClaims } from './interfaces/auth-adapter.interface';

/**
 * How recent a primary sign-in must be to approve a new extension session.
 *
 * A primary sign-in is one that presented a password or a Google id_token. Its
 * instant is recorded on the refresh family and copied into every access token
 * the family mints as `auth_time`, so a renewal KEEPS the original time and
 * only signing in again moves it. Ten minutes covers "signed in, then pressed
 * Connect" while denying a stolen fifteen-minute access token — or a family
 * renewed by a script for days — the power to mint a thirty-day extension
 * family on its own.
 */
export const PRIMARY_SIGN_IN_MAX_AGE_SECONDS = 10 * 60;

/**
 * The `auth_time` claim, when it is a usable epoch-seconds number.
 *
 * Anything else — absent on a token minted before the claim existed, absent on
 * an extension session, or not a finite positive number — is undefined, which
 * the freshness check reads as stale. Failing closed is the point: a token
 * that cannot say when its session last proved a credential has not proved
 * one recently.
 */
export function authTimeOf(claims: AuthClaims): number | undefined {
  const value = claims.auth_time;
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

/**
 * True when the session proved a primary credential within the window.
 *
 * A time up to a second AHEAD of the clock is fresh, not suspicious: a password
 * change stamps its replacement session at a ceiled second. The value is
 * signed by this API, so a caller cannot choose it.
 */
export function isPrimarySignInFresh(
  authTimeSeconds: number | undefined,
  nowSeconds: number = Date.now() / 1000,
): boolean {
  if (authTimeSeconds === undefined) return false;
  return nowSeconds - authTimeSeconds <= PRIMARY_SIGN_IN_MAX_AGE_SECONDS;
}
