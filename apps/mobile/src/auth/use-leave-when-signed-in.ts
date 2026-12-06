/**
 * Sign-in and sign-up have nothing to offer a session: one that already exists when
 * the screen opens, or one just made by its form or by Google. Either way the screen
 * leaves for where the reader was headed (`?next=`), else Home — web's `/login`
 * redirect. An invite this phone is holding steers one sign-in only (taking it parks
 * it): the reader who verified in the browser and came back, as web's first sign-in
 * after verifying continues to `/invite`. Later sign-ins go Home.
 *
 * Also holds an invite the `next` path carries, so it survives the reader leaving
 * the app to confirm a new address.
 */

import { useEffect, useRef } from 'react';
import { useRouter, type Href } from 'expo-router';
import { useAuth } from '@/providers/auth-provider';
import { inviteTokenInNext } from '@/teams/pending-invite-entry';
import { savePendingInvite, takePendingInviteResumePath } from '@/teams/pending-invite';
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
  // Taking the held invite parks it, so a second run would compute Home and replace
  // over the invite: leave once per screen.
  const leftRef = useRef(false);
  useEffect(() => {
    if (!signedIn || leftRef.current) return;
    leftRef.current = true;
    // The held invite is taken only when there is no `next`, so it is spent only by
    // the sign-in it actually steers.
    const target = safeNextPath(next, '') || takePendingInviteResumePath() || HOME_PATH;
    router.replace(target as Href);
  }, [signedIn, next, router]);

  return { forInvite: inviteToken !== null };
}
