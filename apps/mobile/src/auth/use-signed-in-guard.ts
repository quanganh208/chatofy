/**
 * Sends a signed-out reader on a signed-in screen to sign-in, with the path they were
 * on as `next`, so signing in brings them back. Covers a cold start, a sign-out, and a
 * refresh the API refuses while the screen is open. Nobody is judged until the stored
 * session has been read.
 *
 * An effect rather than `<Redirect>`: swapping a navigator out from under a mounted
 * screen crashes Fabric ("addViewAt: View already has a parent").
 */

import { useEffect } from 'react';
import { usePathname, useRouter, type Href } from 'expo-router';
import { useAuth } from '@/providers/auth-provider';
import { appGuardRedirect } from './route-guard';

/**
 * `search` is the query to keep with the path, without `?` — an invite's token, say.
 * Returns whether there is a session to render for.
 */
export function useSignedInGuard(search?: string): boolean {
  const router = useRouter();
  const pathname = usePathname();
  const { session, isLoading } = useAuth();
  const redirect = appGuardRedirect({
    isLoading,
    signedIn: session !== null,
    pathname,
    ...(search ? { search } : {}),
  });
  useEffect(() => {
    if (redirect) router.replace(redirect as Href);
  }, [redirect, router]);
  return !isLoading && session !== null;
}
