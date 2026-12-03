import { ServiceUnavailableException } from '@nestjs/common';

/**
 * Identity could not answer: timeout, refused connection or a 5xx. A 503
 * wherever it surfaces over HTTP — it is a Nest HTTP exception for exactly
 * that — and NEVER a 401: the web signs the user out on a 401 from
 * `/auth/me`, so an outage reported as one would sign everyone out.
 */
export class IdentityUnavailableError extends ServiceUnavailableException {
  constructor(detail: string, options?: { cause?: unknown }) {
    super('Identity is unavailable', {
      cause: options?.cause,
      description: detail,
    });
    this.name = 'IdentityUnavailableError';
  }
}
