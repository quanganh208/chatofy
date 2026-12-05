/**
 * What this phone keeps for the account that just signed out, outside the query
 * cache (which the auth provider clears on any signed-out state): the conversation
 * recordings still in the cache directory, the outcome sentences waiting for a screen,
 * and the invite held across sign-in. None of it may reach the next person to sign in
 * on this phone.
 *
 * Run by the auth provider the moment a session ends, chosen or expired.
 *
 * A recording whose upload is in flight is left to that upload, which removes it when
 * it ends. The held invite is kept when the sign-out is the invite screen's "switch
 * account", which signs out precisely so the invitee can sign in to it.
 */

import { contextOutcome } from '@/ai-context/context-outcome-notice';
import { clearLibraryNotices } from '@/history/library-notice';
import { clearPendingInvite } from '@/teams/pending-invite';
import { teamOutcome } from '@/teams/team-outcome-notice';
import { sweepRecordings } from '@/translate/upload-conversation-audio';

export interface SignOutOptions {
  /** Keep the held invite for the account signing in next. */
  keepPendingInvite?: boolean;
}

export function forgetSignedOutAccount({ keepPendingInvite = false }: SignOutOptions = {}): void {
  sweepRecordings();
  clearLibraryNotices();
  contextOutcome.take();
  teamOutcome.take();
  if (!keepPendingInvite) clearPendingInvite();
}
