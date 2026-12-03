import { z } from 'zod';
import { ApiClientError } from '@chatofy/api-client';
import { extensionCodeRequestSchema } from '@chatofy/types';

/**
 * Signing the browser extension in through this website.
 *
 * The extension opens `/extension/connect?challenge=…` with a PKCE-style challenge
 * (base64url of a SHA-256 over a verifier it keeps to itself). The page asks the API
 * for a one-time code bound to that challenge and to the signed-in account, then
 * hands the code to the extension over `chrome.runtime.sendMessage`. Only the
 * extension holds the verifier, so a code that leaks from this page is worthless to
 * anyone else.
 */

/**
 * The extension's id. Fixed by the manifest `key` in `apps/extension/wxt.config.ts`,
 * so every unpacked install of every build answers to the same one.
 */
export const EXTENSION_ID = 'enpjmmejnkgfekgcbohgjcbbhckngham';

/** The message type the extension's `onMessageExternal` listener accepts. */
export const WEB_SIGN_IN_MESSAGE = 'chatofy:web-sign-in';

/** The page the extension opens, without its query. */
export const CONNECT_PATH = '/extension/connect';

/**
 * base64url of a 32-byte SHA-256 digest: exactly 43 characters, no padding. Checked
 * with the API's own request schema, so a value the API would refuse is answered
 * here — as "open this from the extension" — before it can become a Connect that
 * always fails.
 */
export function isCodeChallenge(value: string | null | undefined): value is string {
  return extensionCodeRequestSchema.safeParse({ codeChallenge: value }).success;
}

/**
 * This page with its challenge, as the `?next=` a sign-in returns to.
 *
 * Root-relative on purpose: `/login` passes `next` through `sameOriginPath`, which
 * accepts only a path on this origin.
 */
export function connectReturnPath(challenge: string): string {
  return `${CONNECT_PATH}?challenge=${encodeURIComponent(challenge)}`;
}

/** `/login`, set to come back to this page once someone has signed in. */
export function loginReturningTo(challenge: string): `/login?next=${string}` {
  return `/login?next=${encodeURIComponent(connectReturnPath(challenge))}`;
}

/**
 * The API refusing a code because the session's last password or Google sign-in is
 * more than ten minutes old. A 403, never a 401, so `authedFetch` does not try to
 * renew on it and nothing signs the reader out: the session is fine, it only has to
 * prove the password (or Google) again before it can approve a new extension.
 */
export function isReauthRequired(err: unknown): boolean {
  return (
    err instanceof ApiClientError && err.status === 403 && err.error.code === 'REAUTH_REQUIRED'
  );
}

/** How handing the code to the extension ended. */
export type DeliveryOutcome = 'connected' | 'expired' | 'failed' | 'unreachable';

/**
 * What the extension answers. Anything that does not match — including no answer at
 * all — is read as "no extension listening", because an install that predates web
 * sign-in has no listener and Chrome then answers `undefined` or sets `lastError`.
 */
const extensionReplySchema = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), reason: z.enum(['expired', 'failed']) }),
]);

/**
 * The slice of `chrome.runtime` a web page can see. It exists on a page only when
 * some installed extension lists the page's origin in `externally_connectable`, so
 * every member is optional and checked at the call.
 */
export interface ExternalRuntime {
  sendMessage?: (extensionId: string, message: unknown, callback: (reply: unknown) => void) => void;
  lastError?: { message?: string } | undefined;
}

/** `chrome.runtime` on this page, or undefined where no extension exposes it. */
export function pageRuntime(): ExternalRuntime | undefined {
  // `chrome` is not part of the DOM typings this app builds against, and it is
  // absent in every browser but Chromium. Read through an optional, structurally
  // typed view rather than declaring a global that would claim it always exists.
  const scope = globalThis as { chrome?: { runtime?: ExternalRuntime } };
  return scope.chrome?.runtime;
}

/**
 * Hand a one-time code to the extension and report how it went.
 *
 * Never rejects: every way of not reaching the extension — no `chrome.runtime`, a
 * synchronous throw, `lastError`, or a reply of the wrong shape — resolves to
 * `unreachable`, which the page answers with a link to install the extension.
 */
export function deliverCodeToExtension(
  code: string,
  runtime: ExternalRuntime | undefined = pageRuntime(),
): Promise<DeliveryOutcome> {
  const send = runtime?.sendMessage;
  if (typeof send !== 'function') return Promise.resolve('unreachable');

  return new Promise<DeliveryOutcome>((resolve) => {
    try {
      send.call(runtime, EXTENSION_ID, { type: WEB_SIGN_IN_MESSAGE, code }, (reply: unknown) => {
        // Read inside the callback: Chrome sets `lastError` only for its duration,
        // and logs "Unchecked runtime.lastError" if nothing reads it there.
        if (runtime?.lastError) {
          resolve('unreachable');
          return;
        }
        const parsed = extensionReplySchema.safeParse(reply);
        if (!parsed.success) resolve('unreachable');
        else if (parsed.data.ok) resolve('connected');
        else resolve(parsed.data.reason);
      });
    } catch {
      resolve('unreachable');
    }
  });
}
