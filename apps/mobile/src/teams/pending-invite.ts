/**
 * An invite this phone holds across sign-in, sign-up and the email check, so a new
 * invitee who leaves the app to verify their address comes back to the invite and
 * not to an empty Home. Web keeps the same entry in localStorage
 * (`apps/web/src/lib/pending-invite.ts`); the phone keeps it in the keystore,
 * where the session already lives.
 *
 * Cleared once the invite is used or reaches a final status; parked when the team is
 * full or the reader is at the team cap. A failed read or write only costs the
 * return trip: the invite still opens again from its email.
 */

import * as SecureStore from 'expo-secure-store';
import {
  inviteResumePath,
  parsePendingInvite,
  serializePendingInvite,
} from './pending-invite-entry.ts';

const KEY = 'chatofy.pendingInvite';

function read() {
  try {
    return parsePendingInvite(SecureStore.getItem(KEY), Date.now());
  } catch {
    return null;
  }
}

export function savePendingInvite(token: string): void {
  try {
    const held = read();
    // The same invite opened again keeps whether it was parked.
    const parked = held?.token === token ? held.parked : false;
    SecureStore.setItem(KEY, serializePendingInvite({ token, savedAt: Date.now(), parked }));
  } catch {
    // The invite can still be opened again from its email.
  }
}

/** The held token, parked or not; null when there is none still good. */
export function readPendingInvite(): string | null {
  return read()?.token ?? null;
}

/** Where a fresh sign-in should continue for a held invite that is not parked. */
export function pendingInviteResumePath(): string | null {
  return inviteResumePath(read());
}

/** Keep the invite for the invite screen, but stop it steering later sign-ins there. */
export function parkPendingInvite(): void {
  const held = read();
  if (!held || held.parked) return;
  try {
    SecureStore.setItem(KEY, serializePendingInvite({ ...held, parked: true }));
  } catch {
    // The entry stays as it was.
  }
}

export function clearPendingInvite(): void {
  void SecureStore.deleteItemAsync(KEY).catch(() => undefined);
}
