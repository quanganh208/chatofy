import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';

import {
  acceptedInternalTokens,
  INTERNAL_CALLER_HEADER,
  INTERNAL_TOKEN_HEADER,
  judgeInternalRequest,
} from './internal-credentials';
import { canonicalPath } from './internal-path.middleware';

/**
 * Mounted on every internal controller, behind `InternalPathMiddleware`: the
 * same check again where the handler is, so a route mounted without the
 * middleware still refuses an unauthenticated caller. Internal controllers are
 * `@Public()` to the user guard, because they authenticate the calling
 * service, not a user.
 */
@Injectable()
export class InternalGuard implements CanActivate {
  private readonly tokens = acceptedInternalTokens();

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const path = canonicalPath(req.originalUrl ?? req.url);
    if (path === null) throw new NotFoundException();
    const verdict = judgeInternalRequest(
      path,
      req.headers[INTERNAL_CALLER_HEADER],
      req.headers[INTERNAL_TOKEN_HEADER],
      this.tokens,
    );
    if (verdict === 'unauthenticated') throw new NotFoundException();
    if (verdict === 'forbidden') throw new ForbiddenException();
    return true;
  }
}
