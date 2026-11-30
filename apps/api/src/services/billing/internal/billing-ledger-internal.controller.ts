import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Headers,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  LEDGER_OPERATIONS,
  type LedgerOperation,
} from '@chatofy/types/internal';

import { Public } from '../../../libs/auth-guard/public.decorator';
import { USER_TOKEN_HEADER } from '../../../libs/credit-ledger-client/http-credit-ledger';
import { UserTokenVerifier } from '../../../libs/identity-client/user-token-verifier';
import { INTERNAL_CALLER_HEADER } from '../../../libs/internal-http/internal-credentials';
import { InternalGuard } from '../../../libs/internal-http/internal.guard';
import {
  CREDIT_LEDGER,
  LedgerUnavailableError,
  type CreditLedgerPort,
} from '../credits/credit-ledger.port';
import { LedgerReplayCache } from './ledger-replay-cache';

/**
 * How old a socket's upgrade token may be and still open a lease: well past
 * any session a person holds open, short of a token that leaked yesterday.
 */
export const OPEN_LEASE_TOKEN_MAX_AGE_SECONDS = 24 * 60 * 60;

const isOperation = (value: string): value is LedgerOperation =>
  Object.hasOwn(LEDGER_OPERATIONS, value);

/**
 * The credit ledger for other services. One route per operation, each body
 * checked against its contract.
 *
 * Who a call is for:
 * - `debit` and `open-lease` take the acting user's access token in
 *   `x-user-token`, and are refused unless its subject is the body's
 *   `userId`. An `open-lease` token may be past its `exp` — the meter opens
 *   leases from timers on sockets that outlive the access TTL — but not older
 *   than a day, and its signature and revocation are still checked.
 * - `extend`, `settle` and `close` act on a lease by id, and the lease row
 *   carries the user it was opened for.
 *
 * `@Public()` per route to the user guard: the caller is a service, proven by
 * `InternalGuard`. Mounted only by the split billing root.
 */
@UseGuards(InternalGuard)
@Controller('internal/billing/ledger')
export class BillingLedgerInternalController {
  constructor(
    @Inject(CREDIT_LEDGER) private readonly ledger: CreditLedgerPort,
    private readonly verifier: UserTokenVerifier,
    private readonly replay: LedgerReplayCache,
  ) {}

  @Public()
  @Post(':operation')
  @HttpCode(200)
  async handle(
    @Param('operation') operation: string,
    @Body() body: unknown,
    @Headers(USER_TOKEN_HEADER) userToken: string | undefined,
    @Headers(INTERNAL_CALLER_HEADER) caller: string,
  ): Promise<unknown> {
    if (!isOperation(operation)) throw new NotFoundException();
    try {
      return await this.dispatch(operation, body, userToken, caller);
    } catch (err) {
      if (err instanceof LedgerUnavailableError) {
        throw new ServiceUnavailableException(
          'The credit ledger is unavailable',
        );
      }
      if (err instanceof RangeError) throw new BadRequestException(err.message);
      throw err;
    }
  }

  private async dispatch(
    operation: LedgerOperation,
    raw: unknown,
    userToken: string | undefined,
    caller: string,
  ): Promise<unknown> {
    const ops = LEDGER_OPERATIONS;
    switch (operation) {
      case 'balance': {
        const body = parse(ops.balance.request, raw);
        return this.ledger.balance(body.userId);
      }
      case 'debit': {
        const body = parse(ops.debit.request, raw);
        await this.requireUser(userToken, body.userId, undefined);
        return this.ledger.debit(body);
      }
      case 'refund':
        return this.ledger.refund(parse(ops.refund.request, raw));
      case 'open-lease': {
        const body = parse(ops['open-lease'].request, raw);
        await this.requireUser(userToken, body.userId, {
          maxAgeSeconds: OPEN_LEASE_TOKEN_MAX_AGE_SECONDS,
        });
        // The key names the call it stands for, so a key reused with another
        // user or amount is a different call, not a replay of the first.
        return this.replay.run(
          `${caller}:open-lease:${body.idempotencyKey}:${body.userId}:${body.want}`,
          () => this.ledger.openLease(body.userId, body.want),
        );
      }
      case 'extend-lease': {
        const body = parse(ops['extend-lease'].request, raw);
        return this.replay.run(
          `${caller}:extend-lease:${body.idempotencyKey}:${body.leaseId}:${body.want}`,
          () => this.ledger.extendLease(body.leaseId, body.want),
        );
      }
      case 'settle-lease':
        return this.ledger.settleLease(parse(ops['settle-lease'].request, raw));
      case 'close-lease':
        return this.ledger.closeLease(
          parse(ops['close-lease'].request, raw).leaseId,
        );
    }
  }

  /**
   * Refuses unless `token` is a valid, unrevoked token for `userId`. An
   * identity outage propagates as a 503, so the caller reads it as the ledger
   * being unavailable, never as a refusal.
   */
  private async requireUser(
    token: string | undefined,
    userId: string,
    expiredUpTo: { maxAgeSeconds: number } | undefined,
  ): Promise<void> {
    if (!token) throw new ForbiddenException('No user token');
    let sub: string;
    try {
      ({ sub } = await this.verifier.verify(
        token,
        expiredUpTo ? { expiredUpTo } : {},
      ));
    } catch (err) {
      if (err instanceof UnauthorizedException)
        throw new ForbiddenException('Invalid user token');
      throw err;
    }
    if (sub !== userId)
      throw new ForbiddenException('User token does not match');
  }
}

function parse<T>(
  schema: {
    safeParse(
      value: unknown,
    ):
      | { success: true; data: T }
      | { success: false; error: { issues: { message: string }[] } };
  },
  raw: unknown,
): T {
  const result = schema.safeParse(raw);
  if (!result.success)
    throw new BadRequestException(result.error.issues[0]?.message);
  return result.data;
}
