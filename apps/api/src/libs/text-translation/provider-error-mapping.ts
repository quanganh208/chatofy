import {
  BadRequestException,
  ServiceUnavailableException,
  type Logger,
} from '@nestjs/common';
import {
  ProviderBusyError,
  ProviderConfigError,
  ProviderConnectionError,
  ProviderNotImplementedError,
  ProviderResponseError,
} from '@chatofy/ai-providers';

/**
 * The speech engine was serving another turn for longer than this one could
 * wait for it.
 *
 * Still a 503 with the same message a REST caller has always had, so
 * that contract is unchanged; its own class so a live turn can tell "lost the
 * queue" from "the backend is broken" and end without audio instead of failing.
 */
export class SpeechEngineBusyException extends ServiceUnavailableException {
  constructor() {
    super('Translation provider request failed');
  }
}

/**
 * Map a provider fault onto the HTTP exception every caller of the speech and
 * translation pipeline has always seen.
 *
 * One mapping for the text translator and the speech pipeline alike, so a
 * meeting's chat line and a live turn fail with the same status and message
 * for the same fault. A `BadRequestException` passes through unchanged; any
 * error this does not recognise is rethrown as is.
 */
export function mapProviderError(err: unknown, logger: Logger): never {
  if (err instanceof BadRequestException) throw err;
  if (err instanceof ProviderConfigError) {
    // Same reason the connection branch below logs its cause: "misconfigured"
    // does not distinguish a missing key from one the API rejected, and the
    // rejection body is the only thing that says which remedy applies.
    logger.error(
      `Provider misconfigured: ${err.message}`,
      err.cause instanceof Error ? err.cause.stack : undefined,
    );
    throw new ServiceUnavailableException(
      'Translation provider is not configured',
    );
  }
  if (err instanceof ProviderNotImplementedError) {
    logger.error(err.message);
    throw new ServiceUnavailableException(
      'Selected translation provider is not available',
    );
  }
  if (err instanceof ProviderConnectionError) {
    // Log the wrapped cause too: the provider message alone ("… request
    // failed") cannot distinguish a down sidecar from a rejected API key,
    // which makes a transport failure undiagnosable from the logs.
    logger.error(
      `Provider request failed: ${err.message}`,
      err.cause instanceof Error ? err.cause.stack : String(err.cause),
    );
    throw new ServiceUnavailableException(
      'Translation provider request failed',
    );
  }
  if (err instanceof ProviderBusyError) {
    logger.warn(`Speech engine busy: ${err.message}`);
    throw new SpeechEngineBusyException();
  }
  if (err instanceof ProviderResponseError) {
    logger.error(`Provider returned an unusable response: ${err.message}`);
    throw new ServiceUnavailableException(
      'Translation provider request failed',
    );
  }
  throw err;
}
