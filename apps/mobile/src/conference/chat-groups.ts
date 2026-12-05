/**
 * How the meeting chat groups its lines, as web's chat panel does: consecutive
 * messages from one sender share a single name-and-time line, and a new sender or
 * a pause of over two minutes starts a new group.
 *
 * Pure (no React Native imports), so it runs under `node --test`.
 */

/** A pause longer than this between one sender's messages starts a new group. */
export const CHAT_GROUP_GAP_MS = 120_000;

interface ChatLine {
  socketId: string;
  sentAt: number;
}

/** Whether `messages[index]` opens a group (and so shows its sender and time). */
export function startsChatGroup(messages: readonly ChatLine[], index: number): boolean {
  const message = messages[index];
  if (!message) return false;
  const prev = index > 0 ? messages[index - 1] : undefined;
  return (
    !prev || prev.socketId !== message.socketId || message.sentAt - prev.sentAt > CHAT_GROUP_GAP_MS
  );
}

/** The group's time stamp, hours and minutes in the reader's locale; empty when it cannot be read. */
export function chatClock(sentAt: number, locale: string | undefined): string {
  try {
    return new Date(sentAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}
