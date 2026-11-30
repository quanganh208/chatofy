import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../../libs/common/config/env.schema';
import {
  IDENTITY_CLIENT,
  profileById,
  type IdentityClientPort,
} from '../../../../libs/identity-client/identity-client.port';
import { normalizeEmail } from '../../../../libs/auth-guard/normalize-email';

/**
 * The allowlist as a set of normalised addresses. Compared through the same
 * `normalizeEmail` sign-in uses, so `Alice@Corp.com ` on the list admits the
 * account stored as `alice@corp.com` — identity means one thing everywhere.
 */
export function parseAllowlist(raw: string | undefined): ReadonlySet<string> {
  const emails = (raw ?? '')
    .split(',')
    .map((entry) => normalizeEmail(entry))
    .filter((entry) => entry.length > 0);
  return new Set(emails);
}

/** Empty or unset means no one: checkout is closed by default. */
export function isCheckoutAllowed(
  email: string | null | undefined,
  allowlist: ReadonlySet<string>,
): boolean {
  if (!email) return false;
  return allowlist.has(normalizeEmail(email));
}

/**
 * Who may buy. Checked at checkout AND again when a payment is granted, so a
 * checkout link made outside the API, or an account removed from the list
 * after it paid, is refused and recorded rather than credited.
 *
 * The email is identity's, read through `IDENTITY_CLIENT` — outside any
 * billing transaction, which is safe because nothing in the allowlist decision
 * depends on the ledger rows that transaction locks. An identity outage
 * throws, so a webhook rolls back and is redelivered rather than refused.
 */
@Injectable()
export class CheckoutAllowlist {
  private readonly allowlist: ReadonlySet<string>;

  constructor(
    config: ConfigService<Env, true>,
    @Inject(IDENTITY_CLIENT) private readonly identity: IdentityClientPort,
  ) {
    this.allowlist = parseAllowlist(
      config.get('BILLING_CHECKOUT_ALLOWLIST', { infer: true }),
    );
  }

  allowsEmail(email: string | null | undefined): boolean {
    return isCheckoutAllowed(email, this.allowlist);
  }

  /** The account's email, or null when there is no such account. */
  async emailOf(userId: string): Promise<string | null> {
    return (await profileById(this.identity, userId))?.email ?? null;
  }

  async allowsUser(userId: string): Promise<boolean> {
    if (this.allowlist.size === 0) return false;
    return this.allowsEmail(await this.emailOf(userId));
  }
}
