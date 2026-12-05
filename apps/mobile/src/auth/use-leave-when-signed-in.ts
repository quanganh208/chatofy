/**
 * Sign-in and sign-up have nothing to offer a session: one that already exists when
 * the screen opens, or one just made by its form or by Google. Either way the screen
 * leaves for where the reader was headed (`?next=`), else an invite this phone is
 * holding for them, else Home — web's `/login` redirect, and its first sign-in after
 * verifying that continues to `/invite`.
 *
 * Also holds an invite the `next` path carries, so it survives the reader leaving
 * the app to confirm a new address.
 */

import { useEffect } from 'react';
import { useRouter, type Href } from 'expo-router';
import { useAuth } from '@/providers/auth-provider';
import { inviteTokenInNext } from '@/teams/pending-invite-entry';
import { pendingInviteResumePath, savePendingInvite } from '@/teams/pending-invite';
import { HOME_PATH, safeNextPath } from './route-guard';

/** Returns whether `next` is an invite, which words the screen for it. */
export function useLeaveWhenSignedIn(next: string | undefined): { forInvite: boolean } {
  const router = useRouter();
  const { session, isLoading } = useAuth();
  const inviteToken = inviteTokenInNext(next);

  useEffect(() => {
    if (inviteToken) savePendingInvite(inviteToken);
  }, [inviteToken]);

  const signedIn = !isLoading && session !== null;
  useEffect(() => {
    if (!signedIn) return;
    router.replace(safeNextPath(next, pendingInviteResumePath() ?? HOME_PATH) as Href);
  }, [signedIn, next, router]);

  return { forInvite: inviteToken !== null };
}
