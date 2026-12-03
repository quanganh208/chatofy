// Events one service publishes for others on a Redis stream. Each stream entry
// carries one envelope, JSON in its `event` field; the consumer validates the
// envelope, then the payload against the schema its `type` names.
import { z } from 'zod';

const instant = z.iso.datetime({ offset: true });

export const serviceEventEnvelopeSchema = z.object({
  /** Unique per event; a consumer that sees one twice may drop the second. */
  id: z.uuid(),
  type: z.string().min(1),
  occurredAt: instant,
  payload: z.unknown(),
});
export type ServiceEventEnvelope = z.infer<typeof serviceEventEnvelopeSchema>;

/**
 * One LLM call, as a row billing writes to `LlmCallRecord`. `id` is set by the
 * producer and is the row's primary key, so a redelivered entry inserts nothing.
 */
/** Postgres `integer`: a value past it fails the insert, so it fails here first. */
const int4 = z.number().int().min(-2_147_483_648).max(2_147_483_647);

export const llmCallRecordedSchema = z.object({
  id: z.string().min(1),
  userId: z.string().nullable(),
  sessionId: z.string().nullable(),
  kind: z.string().min(1),
  purpose: z.string().nullable(),
  host: z.string(),
  model: z.string(),
  ms: int4.nonnegative(),
  ok: z.boolean(),
  inputTokens: int4.nullable(),
  outputTokens: int4.nullable(),
  cachedInputTokens: int4.nullable(),
  promptHash: z.string(),
});
export type LlmCallRecorded = z.infer<typeof llmCallRecordedSchema>;

/**
 * Every session of a user issued before `occurredAt` is revoked: close the
 * live sockets whose token predates it. A socket opened after it survives a
 * late delivery.
 */
export const sessionsRevokeSchema = z.object({
  userId: z.string().min(1),
  occurredAt: instant,
});
export type SessionsRevoke = z.infer<typeof sessionsRevokeSchema>;

/** Every event type, with the payload schema it carries. */
export const SERVICE_EVENTS = {
  'llm-call.recorded': llmCallRecordedSchema,
  'user.sessions.revoke': sessionsRevokeSchema,
} as const;
export type ServiceEventType = keyof typeof SERVICE_EVENTS;
export type ServiceEventPayload<T extends ServiceEventType> = z.infer<(typeof SERVICE_EVENTS)[T]>;
