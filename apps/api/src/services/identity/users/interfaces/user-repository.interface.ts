/** DI injection token for the user repository. */
export const USER_REPOSITORY = Symbol('USER_REPOSITORY');

/**
 * Minimal user shape stored in the database.
 *
 * Deliberately carries NO `passwordHash`. This is the type every consumer above
 * the repository sees — UsersService, the mapper, the controllers — so a hash
 * cannot reach a response by being spread into one. Code that genuinely needs
 * the hash asks for `UserCredentials` by name.
 */
export interface UserRecord {
  id: string;
  email: string;
  name?: string;
  /**
   * The language this account's MAIL is written in.
   *
   * On `UserRecord` rather than beside the hash, because unlike `passwordHash` and
   * `passwordChangedAt` this one is safe — and useful — in a response: the settings
   * screen has to be able to show what it is set to.
   *
   * A bare `string` here, matching the column. What may be WRITTEN is narrowed at the
   * HTTP boundary; a row written by a newer build must still read.
   */
  locale: string;
  /**
   * The R2 object key for this account's avatar, absent when there is none.
   *
   * A key, not a URL: the public origin is configuration, so moving the bucket
   * behind a different domain is an env change rather than an UPDATE over every
   * row. `toUserContract` composes the URL at the response boundary.
   */
  avatarKey?: string;
  /**
   * When this row's avatar last changed by any means — set, removed, or imported.
   *
   * Absent is the only state that permits a Google picture import. `avatarKey`
   * alone cannot carry that meaning: a removed avatar leaves the same absence as
   * one that never existed, and re-importing over a removal would leave a Google
   * user no way to have no picture.
   */
  avatarChangedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * A user plus the secret material only the auth flow may read.
 *
 * Two callers exist and both are inside AuthService: verifying a password at
 * login, and deciding whether a Google identity may link to an existing row.
 * The second only reads whether `passwordHash` is null — a row that never
 * proved password control is safe to link, one that did is not.
 */
export interface UserCredentials {
  user: UserRecord;
  passwordHash: string | null;
  /**
   * The Google identity already attached to this row, if any.
   *
   * Carried here rather than on `UserRecord` for the same reason the hash is:
   * only the linking policy has any business reading it, and it needs to know
   * whether the row is ALREADY linked to a different identity before it
   * overwrites one.
   */
  googleSub: string | null;
}

/**
 * The auth state read on every authenticated request and every socket upgrade.
 *
 * A type of its own rather than two more fields on `UserRecord`, for the same
 * reason `UserCredentials` is one: a widened `UserRecord` is spread into
 * responses all over this codebase, and a revocation timestamp on it would be
 * one careless mapper away from a payload. Nothing above the auth path can even
 * name this shape.
 */
/** What `updatePasswordHash` wrote: the row, and the stamp it actually recorded. */
export interface PasswordHashWrite {
  user: UserRecord;
  changedAt: Date;
}

export interface UserAuthState {
  id: string;
  /**
   * When this row's password last changed, or null if it never has. Compared
   * against a token's `iat` — see `JwtAuthAdapter.verifyToken`.
   */
  passwordChangedAt: Date | null;
  /**
   * When every session was last ended at once (refresh-token reuse), or null.
   * Revokes ACCESS tokens issued before it; see `isRevokedBySessionsRevoke`.
   */
  sessionsRevokedAt: Date | null;
}

/** Which unique column refused a write. */
export type UniqueUserField = 'email' | 'googleSub';

/**
 * A create lost a race to a unique index.
 *
 * Exists because checking `findByEmail` and then calling `create` is two
 * statements, and nothing holds the gap: two registrations of one address both
 * see no row and both insert. The database is the only thing that actually
 * decides, and it decides by refusing the loser.
 *
 * Thrown by the REPOSITORY rather than mapped to an HTTP status there — this
 * layer has no Nest imports and gains none here, so the seam keeps describing
 * storage while `AuthService` keeps owning what a caller is told. Every
 * implementation of `UserRepository` must raise it, including the in-memory
 * double: a test that cannot lose the race cannot prove the mapping.
 */
export class UserAlreadyExistsError extends Error {
  constructor(readonly field: UniqueUserField) {
    super(`A user with that ${field} already exists`);
    this.name = 'UserAlreadyExistsError';
  }
}

/** Fields accepted when creating a new user. */
export interface CreateUserDto {
  email: string;
  name?: string;
  /**
   * Carried from the registration request, because the row does not exist yet when
   * the verification mail is composed. Absent falls to the column default.
   */
  locale?: string;
  /** argon2 hash. Absent for a Google-first account that never chose a password. */
  passwordHash?: string;
  /** Google's `sub` claim, when the account was created by a Google login. */
  googleSub?: string;
}

/**
 * Backend-agnostic user repository interface.
 * Default impl: PrismaUserRepository. Swap freely (e.g. in-memory for tests).
 */
export interface UserRepository {
  findById(id: string): Promise<UserRecord | null>;
  /** The rows that exist among `ids`, in no particular order; absent ids are skipped. */
  findManyByIds(ids: readonly string[]): Promise<UserRecord[]>;
  findByEmail(email: string): Promise<UserRecord | null>;
  /**
   * Inserts a new user.
   *
   * Throws {@link UserAlreadyExistsError} when a unique column already holds the
   * value — the race a preceding existence check cannot close.
   */
  create(dto: CreateUserDto): Promise<UserRecord>;

  /** Looks up a user by Google's stable subject claim. */
  findByGoogleSub(googleSub: string): Promise<UserRecord | null>;
  /** The one read that returns secret material — see UserCredentials. */
  findCredentialsByEmail(email: string): Promise<UserCredentials | null>;
  /**
   * The per-request revocation read: id and the two revocation stamps,
   * nothing else.
   *
   * Narrow on purpose. This runs on every authenticated request and every socket
   * upgrade, and it returns a value that must never reach a response — so it
   * returns the fields the check needs and cannot carry another.
   *
   * Null means the row is gone, which the auth path treats as "no identity".
   */
  findAuthStateById(id: string): Promise<UserAuthState | null>;
  /**
   * Ends every session issued before `at`: stamps `sessionsRevokedAt` with the
   * later of `at` and one second after the stamp already there, under a row
   * lock. So the stamp never moves backwards, and each revoke lands strictly
   * after the last, which a renewal clamped up to the earlier stamp needs.
   * Returns the stamp written, or null when the row is gone.
   */
  revokeAllSessions(id: string, at: Date): Promise<Date | null>;
  /**
   * Credentials by id rather than by email — what a redeemed reset token has.
   *
   * The token names a user id; deriving its signing key needs that row's current
   * `passwordHash`, which is what makes a reset link die the moment the password
   * changes.
   */
  findCredentialsById(id: string): Promise<UserCredentials | null>;
  /**
   * Sets a new password hash and stamps when it changed, in one write.
   *
   * One method rather than widening `UpdateUserDto`, mirroring `linkGoogleSub`:
   * `update` takes a DTO built from a request body, and a hash must never be
   * something a client can put there. The two fields move together because a
   * hash written without its timestamp is a reset that revokes nothing.
   *
   * `changedAt` is supplied by the caller from the app clock — the same clock
   * that stamps a token's `iat` — rather than defaulted here, so the comparison
   * has no skew to reason about.
   *
   * THE STAMP ONLY MOVES FORWARD, by at least a second. What is written is
   * `max(changedAt, previous + 1s)`, and the value actually written is returned.
   * Two changes ceiled into the same second would otherwise share a stamp, and a
   * password change mints its caller a session AT its stamp — so a reset
   * completed in that same second would compare equal against it and let the
   * session it exists to end survive. The caller must use the returned stamp,
   * never its own `changedAt`, for anything it mints.
   *
   * `expectedHash`, when given, makes the write conditional on the row still
   * holding the hash the caller verified against: the read-then-write window is
   * one argon2 hash long, and without it a change could overwrite a reset that
   * committed inside it. Null when that condition fails or the row is gone — a
   * lost race, not an error.
   */
  updatePasswordHash(
    id: string,
    passwordHash: string,
    changedAt: Date,
    expectedHash?: string,
  ): Promise<PasswordHashWrite | null>;
  /**
   * Attaches a Google identity to a row that has none.
   *
   * Conditional on `googleSub` still being null, and returns null when it is
   * not. That is what closes the race between two logins for the same new
   * identity, which a check-then-write in the service cannot.
   */
  linkGoogleSub(id: string, googleSub: string): Promise<UserRecord | null>;
  /**
   * Changes the language this account's mail is written in.
   *
   * Its own method rather than a general `update`, for the same reason
   * `updatePasswordHash` and `linkGoogleSub` are: a DTO built from a request body
   * must not be able to name a column the caller has no business setting, and the
   * safest way to guarantee that is to have no method that would accept one.
   */
  updateLocale(id: string, locale: string): Promise<UserRecord>;
  /**
   * Sets or clears this row's avatar key and stamps when it changed, in one write.
   *
   * One method rather than a widened DTO, for the reason `updateLocale` gives: a
   * DTO built from a request body must not be able to name a column the caller has
   * no business setting. The two fields move together because a key written without
   * its timestamp leaves the Google import able to overwrite a deliberate choice.
   *
   * `changedAt` is supplied by the caller from the app clock, matching
   * `updatePasswordHash`, so there is no second clock to reason about.
   *
   * `expectedKey` makes the write conditional on the key still being what the
   * caller read, closing the read-then-write window the same way `linkGoogleSub`
   * closes its own. Null means "only if there is currently no key"; omitting it
   * writes unconditionally. Returns null when the condition no longer holds — a
   * lost race, not an error.
   */
  updateAvatarKey(
    id: string,
    avatarKey: string | null,
    changedAt: Date,
    expectedKey?: string | null,
  ): Promise<UserRecord | null>;
}
