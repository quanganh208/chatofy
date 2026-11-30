import type { LlmCallEvent } from '@chatofy/ai-providers';

import type { LlmCallScope } from './llm-call-scope';

/**
 * Where every paid model call is handed once its log line is written.
 *
 * The providers are built in a plain factory outside DI, so they cannot inject
 * a sink. They reach it through {@link currentLlmCallSink}, which the bound
 * implementation sets for its own lifetime; with none set, an event is only
 * logged. Billing owns the implementation that writes the rows, so a service
 * that makes model calls depends on this port and nothing that touches Prisma.
 */
export interface LlmCallSinkPort {
  /** Queue one event. Synchronous; must never throw into the call it describes. */
  record(event: LlmCallEvent, scope: LlmCallScope | undefined): void;
}

let currentSink: LlmCallSinkPort | null = null;

/** Point every provider's `onCall` at a sink, or back at log-only with `null`. */
export function setLlmCallSink(sink: LlmCallSinkPort | null): void {
  currentSink = sink;
}

/** The sink events are handed to, or `null` when only the log line is written. */
export function currentLlmCallSink(): LlmCallSinkPort | null {
  return currentSink;
}
