/**
 * The call to return to after leaving the room screen without pressing Leave —
 * web's `ACTIVE_CALL_KEY` in `sessionStorage`. Held in memory for the life of the
 * app process, which is what a browser tab's session storage is: set on join,
 * cleared by Leave, by any state in which the call is over, by the end screen, and
 * by reaching the room's pre-join screen (the way back in, so the lobby must not
 * bounce there a second time).
 *
 * Pure (no React Native imports), so it runs under `node --test`.
 */

let activeRoomId: string | null = null;

export function rememberActiveCall(roomId: string): void {
  activeRoomId = roomId;
}

export function activeCall(): string | null {
  return activeRoomId;
}

/** Forgets the active call; with `roomId`, only when it is that room's. */
export function forgetActiveCall(roomId?: string): void {
  if (roomId === undefined || activeRoomId === roomId) activeRoomId = null;
}
