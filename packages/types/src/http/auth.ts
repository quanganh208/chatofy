// Auth HTTP contracts — schema-first. Request schemas validate INPUT (so email
// format is enforced here); response/domain schemas stay permissive on output.
import { z } from 'zod';
import { userSchema } from '../domain/user.js';

/**
 * Every length bound the auth contracts enforce, in one block.
 *
 * Named and gathered rather than spelled inline at each field, because the same
 * bound has to hold at more than one route and the drift is silent when it does
 * not: a reset that accepted a password registration would have refused, or a
 * login that rejected a password registration had accepted, is a locked-out user
 * with a validation error that names no rule. One constant per bound means the
 * second route cannot disagree with the first.
 *
 * Each is a CEILING ON COST as much as a rule about content. Every one of these
 * fields arrives on an unauthenticated route, and each is measured before any
 * work is done with it — see the individual notes.
 */
export const AUTH_LIMITS = {
  /**
   * RFC 5321's maximum for a whole address (64 local + @ + 254 total is the
   * practical reading, and 254 is what every mailbox provider enforces). Above
   * this an address cannot be delivered to, so accepting one only stores a row
   * whose verification mail can never arrive.
   */
  maxEmail: 254,

  /**
   * Eight. The floor a new password has to clear, and the ONLY strength rule
   * here — length is the one requirement that measurably helps; composition
   * rules push people toward `Password1!` and a rule this file cannot check
   * against a breach corpus is a rule that costs users more than attackers.
   */
  minPassword: 8,

  /**
   * The longest password any route accepts.
   *
   * Not a strength rule — a cost ceiling. Every route that takes a password
   * spends an argon2 hash or verify on it, and argon2 feeds the whole input
   * through Blake2b before its memory-hard work starts, so the caller picks how
   * much of that they buy. Unbounded, one request can carry megabytes (the JSON
   * body limit is 12 MB, raised so `POST /translate` can hold base64 audio) into
   * a hash on the same libuv threadpool the translate pipeline uses. The route
   * throttles bound how OFTEN that happens; this bounds how BIG each one is.
   *
   * 128 is far above what a password manager generates and far below where the
   * input cost shows next to the memory cost. OWASP asks that at least 64 be
   * allowed; this doubles that.
   */
  maxPassword: 128,

  /** A name has to be something. */
  minName: 1,

  /**
   * The maximum is not cosmetic: this value is embedded in the registration JWT
   * that becomes `?token=…` in the mailed verification link, so an unbounded
   * name produces a link past what mail clients wrap and past several proxies'
   * request-line limits — and that user's verification then silently never
   * works.
   */
  maxName: 80,

  /** A token has to be something. */
  minToken: 1,

  /**
   * Comfortably above the longest token this app mints — the registration one,
   * which carries an address, a name and a sealed hash — and far below what
   * makes signature verification worth doing as an attack. Without it a caller
   * can hand an unauthenticated route megabytes to base64-decode and HMAC.
   */
  maxToken: 4096,
} as const;

/**
 * The one email rule, referenced rather than restated.
 *
 * Format AND length together: `z.email()` alone bounds neither, so the two
 * always travel as a pair.
 */
export const emailSchema = z.email().max(AUTH_LIMITS.maxEmail);

/**
 * The one password RULE — what a new password must satisfy.
 *
 * Registration and reset share it, so a reset cannot set a password
 * registration would have refused. Login does NOT use this: see below.
 */
export const passwordSchema = z.string().min(AUTH_LIMITS.minPassword).max(AUTH_LIMITS.maxPassword);

/**
 * The one token rule, shared by the two routes that redeem a mailed link.
 */
export const linkTokenSchema = z.string().min(AUTH_LIMITS.minToken).max(AUTH_LIMITS.maxToken);

export const loginRequestSchema = z.object({
  email: emailSchema,
  /**
   * Bounded at the same maximum, and deliberately NOT `passwordSchema`.
   *
   * Login checks a credential; it does not enforce a rule. Applying the minimum
   * here would answer a seven-character attempt with a validation error rather
   * than the generic 401 — telling the caller "no account has a password this
   * short", which is a fact about the rules, not about the account, but which
   * still splits one answer into two. The maximum is a cost ceiling and applies
   * regardless, because a verify costs what a hash costs.
   */
  password: z.string().min(1).max(AUTH_LIMITS.maxPassword),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

/**
 * The language a request is being made in, for the mail it causes.
 *
 * Optional and coerced, never rejected: it is attacker-controlled, and the two
 * routes that take it — register and forgot-password — both answer identically
 * whatever the address is. A schema that threw on `locale=xx` would answer one
 * request with a 400 and another with a 202, which is a difference an attacker
 * can produce at will and read.
 *
 * `catch` rather than `default` because it also swallows a wrong TYPE. `default`
 * only fills an absent value; `{ locale: 42 }` would still fail.
 */
export const requestLocaleSchema = z
  .enum(['en', 'vi', 'zh'])
  .catch('en')
  .optional()
  .transform((value) => value ?? 'en');

export const registerRequestSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  // Bounded (see AUTH_LIMITS.maxName), and stripped of control characters.
  //
  // The CR/LF strip is the second half. Nothing user-supplied reaches a mail
  // body, subject or header today, and the dispatch type has no field for it —
  // but a greeting is the obvious future addition, and a name carrying
  // `\r\n` is a header-injection payload waiting for one. Refused at the edge
  // rather than relied upon to be re-stripped at every boundary later.
  name: z
    .string()
    .min(AUTH_LIMITS.minName)
    .max(AUTH_LIMITS.maxName)
    // eslint-disable-next-line no-control-regex
    .refine((value) => !/[\u0000-\u001f\u007f]/.test(value), {
      message: 'Name cannot contain control characters',
    }),
  // Carried because no `User` row exists yet to read it from — the row is what
  // this request eventually creates, and the verification mail goes out before it
  // does. It is persisted with the row, so every later mail reads the column.
  locale: requestLocaleSchema,
  // App builds before every mailed link became a web link still send `client`.
  // `z.object` drops keys it does not declare, so that field is ignored, not refused.
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

// Verification: the token from the mailed link, and nothing else. The account it
// creates is described entirely by the token — an email or a name in this
// body would be a second, caller-controlled source for facts the token already
// carries, and the token is the one that was mailed to a proven address.
export const verifyEmailRequestSchema = z.object({
  token: linkTokenSchema,
});
export type VerifyEmailRequest = z.infer<typeof verifyEmailRequestSchema>;

export const forgotPasswordRequestSchema = z.object({
  email: emailSchema,
  // Used ONLY by the no-account branch, which by construction has no row to read a
  // locale from. The found branch reads the column instead — see
  // `password-reset.service.ts`, where the reason this must not be a lookup is the
  // whole point: a language difference between the two answers would be the
  // account-existence oracle the uniform response exists to close.
  locale: requestLocaleSchema,
});
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

export const resetPasswordRequestSchema = z.object({
  token: linkTokenSchema,
  password: passwordSchema,
});
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

/**
 * POST /auth/change-password — a signed-in user replacing their own password.
 *
 * `currentPassword` is checked, not ruled: bounded like login's field and for the
 * same reason, so a seven-character current password gets "incorrect" rather than a
 * validation error about rules it was never subject to. `newPassword` is the one
 * password RULE, shared with register and reset so none of the three can set a
 * password another would refuse.
 *
 * No user id, and there must not be one: the row is the caller's, named by the
 * verified token. A field naming whose password to change is an account takeover.
 */
export const changePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1).max(AUTH_LIMITS.maxPassword),
  newPassword: passwordSchema,
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

/**
 * What register, verify, forgot and reset answer with.
 *
 * One shape for all four, and it carries a message and nothing else. That is not
 * minimalism: register answers a fresh address and an already-registered one
 * IDENTICALLY, so anything derived from which case occurred — an id, a status
 * flag, a different wording — would be the account-existence oracle these routes
 * exist to close. A shared schema makes divergence a compile error rather than a
 * judgement call at four call sites.
 *
 * The web client validates every response against a schema, so a body with no
 * schema has nothing to parse against.
 */
/**
 * What the answer MEANS, separate from the words it happens to be in.
 *
 * The words are English, minted by the api, and a Vietnamese page rendering them
 * would have its most prominent line in the wrong language. So the wire carries a
 * code and each surface supplies its own prose — the same seam
 * `web/src/components/auth/auth-error-message.ts` already uses for failures,
 * extended to the successes.
 *
 * `message` stays, and is not deprecated. It is the answer for any consumer with no
 * dictionary — curl, a future surface, the api's own OpenAPI page — and it is what
 * makes adding this a widening rather than a break.
 *
 * **Registration has exactly one code**, which is the whole point: a fresh address
 * and an already-registered one answer identically, and a code that differed between
 * them would be the account-existence oracle in machine-readable form. Verify-email's
 * two are safe for the reason recorded beside `VERIFY_EMAIL_MESSAGES`: reaching
 * either needs a token only someone who knows the address holds.
 */
export const authMessageCodeSchema = z.enum([
  'REGISTRATION_ACCEPTED',
  'ACCOUNT_CREATED',
  'ACCOUNT_ALREADY_EXISTS',
  'RESET_REQUESTED',
  'PASSWORD_RESET_DONE',
]);
export type AuthMessageCode = z.infer<typeof authMessageCodeSchema>;

export const authMessageSchema = z.object({
  code: authMessageCodeSchema,
  message: z.string(),
});
export type AuthMessage = z.infer<typeof authMessageSchema>;

/**
 * The two messages `POST /auth/verify-email` answers with.
 *
 * Shared rather than owned by the API alone, because the web page has to tell
 * them apart: a re-followed link must render as a plain notice, not an error,
 * and both cases are a 200. Matching on a substring of copy that lived only in
 * the API would break on a reword — silently, and with green tests on BOTH
 * sides, since each mocks the other. Here, a reword that forgets the caller is
 * a compile error instead.
 *
 * Distinguishing the two leaks nothing: reaching either needs a valid
 * verification token, which only someone who already knows the address holds.
 *
 * The web page now tells them apart by `code`, which is what this note asked for
 * without having the mechanism. These strings stay as the api's English answer and
 * as the reason the two cases are documented together.
 */
export const VERIFY_EMAIL_MESSAGES = {
  created: 'Your account is ready. Sign in to get started.',
  alreadyExists: 'That account already exists. Sign in to get started.',
} as const;

/**
 * `PATCH /auth/me` — the only field an account holder may change about their row.
 *
 * A schema of its own rather than a partial of `userSchema`: everything else there
 * is either assigned by the server (`id`, `createdAt`) or changed through a flow
 * with its own proof (`email`, the password). A partial would make those look
 * writable and rely on the handler to remember they are not.
 *
 * Strict about the value, unlike the request schemas above. This one is called by an
 * authenticated user changing their own setting, so a 400 on nonsense tells the
 * caller something true and leaks nothing.
 */
export const updateMeRequestSchema = z.object({
  locale: z.enum(['en', 'vi', 'zh']),
});
export type UpdateMeRequest = z.infer<typeof updateMeRequestSchema>;

/**
 * PUT /auth/me/avatar body — the image itself, and nothing else.
 *
 * No user id, for the reason `updateMeRequestSchema` gives: a field naming whose
 * row to change turns a settings endpoint into a horizontal-privilege
 * escalation, and the safest way to guarantee it is absent is to have no field
 * for it. The row is the caller's own, taken from the verified token.
 *
 * RAW base64, not a data URL. A data-URL prefix declares a mime type the API is
 * not allowed to trust — the bytes decide, via the storage module's sniff — so
 * accepting one would be a format to parse for a value that gets discarded.
 *
 * The max is a pre-decode guard on the DECODE allocation only. It is NOT a
 * memory bound on the request: this schema runs in a Nest pipe, downstream of
 * the body parser, so the transport has already read and JSON-parsed the payload
 * by the time zod sees anything. The route-scoped body limit is what bounds
 * that. 400_000 base64 characters is ~300KB decoded, comfortably above the
 * 256KB byte cap the API enforces after decoding.
 */
export const uploadAvatarRequestSchema = z.object({
  image: z.string().min(1).max(400_000),
});
export type UploadAvatarRequest = z.infer<typeof uploadAvatarRequestSchema>;

// Google login — the client hands over the id_token it received from Google and
// the API verifies it server-side against Google's JWKS. Only the id_token
// crosses this boundary: an access_token would prove nothing about identity.
export const googleLoginRequestSchema = z.object({
  idToken: z.string().min(1),
});
export type GoogleLoginRequest = z.infer<typeof googleLoginRequestSchema>;

export const authTokenSchema = z.object({
  accessToken: z.string(),
  /**
   * Populated by every route that mints a session. It stays OPTIONAL rather
   * than becoming required: `POST /auth/refresh` under the grace window and any
   * future route that renews only the access half would otherwise be unable to
   * answer this shape at all, and a client written against the old contract
   * still parses a response that carries it.
   *
   * Opaque to the client — 256 bits of `randomBytes`, not a JWT. It carries no
   * `iat`, no subject and no expiry a client can read; only Redis knows what it
   * means. One use only: presenting it returns a NEW one, and presenting a
   * spent one outside the rotation grace window revokes the whole family.
   */
  refreshToken: z.string().optional(),
  expiresAt: z.string(),
});
export type AuthToken = z.infer<typeof authTokenSchema>;

/**
 * `POST /auth/refresh` — trade a refresh token for a fresh pair.
 *
 * Bounded by the SAME ceiling every other unauthenticated token route uses.
 * The route hashes whatever it is given, so the bound is what stops a caller
 * handing it megabytes to SHA-256.
 */
export const refreshRequestSchema = z.object({
  refreshToken: z.string().min(AUTH_LIMITS.minToken).max(AUTH_LIMITS.maxToken),
});
export type RefreshRequest = z.infer<typeof refreshRequestSchema>;

/**
 * `POST /auth/revoke` — end this browser's refresh family on sign-out.
 *
 * The same single field as {@link refreshRequestSchema}, deliberately NOT the
 * same schema. The two routes are free to diverge later — revoke could grow a
 * reason, refresh could grow a device hint — and sharing one object would make
 * that an editing hazard for both rather than an addition to one.
 */
export const revokeRequestSchema = z.object({
  refreshToken: z.string().min(AUTH_LIMITS.minToken).max(AUTH_LIMITS.maxToken),
});
export type RevokeRequest = z.infer<typeof revokeRequestSchema>;

export const authSessionSchema = z.object({
  user: userSchema,
  token: authTokenSchema,
});
export type AuthSession = z.infer<typeof authSessionSchema>;

/**
 * Exactly 43 base64url characters: the unpadded encoding of 32 bytes.
 *
 * Every value in the extension sign-in exchange is that size — the PKCE
 * verifier is 32 random bytes, its challenge is a SHA-256 digest, and the
 * one-time code is 32 random bytes — so one exact pattern bounds all three and
 * refuses padding, whitespace and the `+`/`/` alphabet before anything is hashed.
 */
const base64Url32Bytes = z
  .string()
  .length(43)
  .regex(/^[A-Za-z0-9_-]{43}$/, 'Expected 43 base64url characters');

/**
 * `POST /auth/extension/code` — the signed-in web asks for a one-time code to
 * hand to the browser extension. `codeChallenge` is base64url(SHA-256(verifier))
 * where the verifier never leaves the extension (PKCE, method S256 only).
 */
export const extensionCodeRequestSchema = z.object({
  codeChallenge: base64Url32Bytes,
});
export type ExtensionCodeRequest = z.infer<typeof extensionCodeRequestSchema>;

/** The one-time code and the instant (ISO 8601) after which it no longer redeems. */
export const extensionCodeSchema = z.object({
  code: z.string(),
  expiresAt: z.string(),
});
export type ExtensionCode = z.infer<typeof extensionCodeSchema>;

/**
 * `POST /auth/extension/token` — the extension trades the code plus the
 * verifier it kept for a fresh session (answered as {@link authSessionSchema}).
 */
export const extensionTokenRequestSchema = z.object({
  code: base64Url32Bytes,
  codeVerifier: base64Url32Bytes,
});
export type ExtensionTokenRequest = z.infer<typeof extensionTokenRequestSchema>;
