/**
 * An invite this phone holds across sign-in, sign-up and the email check, so a new
 * invitee who leaves the app to verify their address comes back to the invite and
 * not to an empty Home. Web keeps the same entry in localStorage
 * (`apps/web/src/lib/pending-invite.ts`); the phone keeps it in the keystore,
 * where the session already lives.
 *
 * Cleared once the invite is used or reaches a final status; parked when the team is
 * full, the reader is at the team cap, the invite was sent to another address, or a
 * sign-in has already been steered to it once. A failed read or write only costs the
 * return trip: the invite still opens again from its email.
 */

import * as SecureStore from 'expo-secure-store';
import {
  entryToSave,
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

/** Holds `token`; `unpark` makes it resumable again (see `entryToSave`). */
export function savePendingInvite(token: string, { unpark = false } = {}): void {
  try {
    SecureStore.setItem(
      KEY,
      serializePendingInvite(entryToSave(read(), token, Date.now(), unpark)),
    );
  } catch {
    // The invite can still be opened again from its email.
  }
}

/** The held token, parked or not; null when there is none still good. */
export function readPendingInvite(): string | null {
  return read()?.token ?? null;
}

/**
 * Where a sign-in should continue for a held invite that is not parked, without
 * using it up: the email check's hand-off to sign-in, which carries it as `next`.
 */
export function pendingInviteResumePath(): string | null {
  return inviteResumePath(read());
}

/**
 * The same path, once: the invite is parked as it is taken, so it steers this one
 * sign-in (the reader who verified in the browser and came back to the app) and no
 * later one — web resumes an invite only on the first sign-in after verifying.
 */
export function takePendingInviteResumePath(): string | null {
  const path = pendingInviteResumePath();
  if (path) parkPendingInvite();
  return path;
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
  // Emptied synchronously, as save and park write, so a save straight after cannot be
  // erased by a late asynchronous delete; an empty value reads as no invite.
  try {
    SecureStore.setItem(KEY, '');
  } catch {
    // The write failed: delete instead, late but better than a spent invite steering
    // one more sign-in.
    void SecureStore.deleteItemAsync(KEY).catch(() => undefined);
  }
}
