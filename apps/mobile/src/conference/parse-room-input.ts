/**
 * A room id from whatever the reader has: the id itself, the meeting link web shares
 * (`…/conference/<id>`, which is also what web's invite QR encodes), the app's own
 * `chatofy://conference/<id>`, or a link carrying `?room=<id>`. Null unless the result
 * is an id `POST /conference` could have minted — the same rule as web's
 * `parse-room-input.ts`.
 *
 * Read with patterns rather than `new URL`: React Native's URL does not implement
 * `pathname` or `searchParams` on every engine.
 */

import { conferenceRoomIdSchema } from '@chatofy/types/events';

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function parseRoomInput(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  const inPath = /\/conference\/([^/?#\s]+)/.exec(text)?.[1];
  const inQuery = /[?&]room=([^&#\s]+)/.exec(text)?.[1];
  const candidate = inPath ? decode(inPath) : inQuery ? decode(inQuery) : text;
  return conferenceRoomIdSchema.safeParse(candidate).success ? candidate : null;
}
