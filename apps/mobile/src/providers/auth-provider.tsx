import {
  createContext,
  useCallback,
  use,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Locale } from '@chatofy/i18n';
import { forgetSignedOutAccount, type SignOutOptions } from '@/auth/forget-signed-out-account';
import { authClient } from '@/clients/auth-client';
import type { AuthClient, AuthMessage, AuthSession } from '@/clients/auth-client.interface';

interface AuthContextValue {
  session: AuthSession | null;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signInWithGoogle: (idToken: string) => Promise<void>;
  /** Resolves with what to tell the user; it does not sign them in. */
  signUp: (email: string, password: string, name: string, locale: Locale) => Promise<AuthMessage>;
  /** Ends the session and forgets what this phone kept for the account. */
  signOut: (options?: SignOutOptions) => Promise<void>;
  forgotPassword: (email: string, locale: Locale) => Promise<AuthMessage>;
  verifyEmail: (token: string) => Promise<AuthMessage>;
  resetPassword: (token: string, password: string) => Promise<AuthMessage>;
  /** Changes the password; the replacement session the API answers with becomes this one. */
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Tests pass their own AuthClient; the app uses the shared instance.
const defaultClient: AuthClient = authClient;

interface AuthProviderProps {
  children: ReactNode;
  client?: AuthClient;
}

export function AuthProvider({ children, client = defaultClient }: AuthProviderProps) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const queryClient = useQueryClient();
  const sessionRef = useRef<AuthSession | null>(null);
  // Set by a sign-out that hands its held invite to the next account.
  const keepInviteRef = useRef(false);

  /**
   * Every session change goes through here. The moment a session ends — a chosen
   * sign-out (the client clears it before its best-effort revoke) or a refresh the
   * server refused — what this phone kept for that account is forgotten, before the
   * sign-in screen can be used, so nothing saved after it is touched.
   */
  const applySession = useCallback((next: AuthSession | null) => {
    if (sessionRef.current !== null && next === null) {
      forgetSignedOutAccount({ keepPendingInvite: keepInviteRef.current });
      keepInviteRef.current = false;
    }
    sessionRef.current = next;
    setSession(next);
  }, []);

  // Query keys do not name the account, so what one person fetched must not be
  // there for the next to sign in on this phone.
  useEffect(() => {
    if (!isLoading && session === null) queryClient.clear();
  }, [isLoading, session, queryClient]);

  useEffect(() => {
    let cancelled = false;
    // Subscribed before the first read, so a refresh that ends the session (401)
    // while the store loads still signs the app out.
    const unsubscribe = client.onAuthChange(applySession);

    const init = async () => {
      try {
        const stored = await client.getSession();
        if (!cancelled) applySession(stored);
      } catch {
        if (!cancelled) applySession(null);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void init();
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [client, applySession]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      applySession(await client.signIn(email, password));
    },
    [client, applySession],
  );

  const signInWithGoogle = useCallback(
    async (idToken: string) => {
      applySession(await client.signInWithGoogle(idToken));
    },
    [client, applySession],
  );

  /**
   * Begins registration; it does NOT produce a session.
   *
   * Registering creates no account — one exists only once the mailed
   * verification link is followed — so there is nothing to put in the session
   * here. The caller shows the returned message and sends the user to sign in
   * after they have followed the link.
   */
  const signUp = useCallback(
    async (email: string, password: string, name: string, locale: Locale) => {
      return client.signUp(email, password, name, locale);
    },
    [client],
  );

  const signOut = useCallback(
    async (options?: SignOutOptions) => {
      keepInviteRef.current = options?.keepPendingInvite ?? false;
      try {
        // The client clears the session and tells its listener (applySession)
        // before the revoke round trip, so nothing here runs after a new sign-in.
        await client.signOut();
      } finally {
        // A sign-out that failed must not let a later expiry keep the invite.
        keepInviteRef.current = false;
      }
    },
    [client],
  );

  // These begin or finish an email flow; none of them touches the session, so they
  // pass straight through to the client.
  const forgotPassword = useCallback(
    (email: string, locale: Locale) => client.forgotPassword(email, locale),
    [client],
  );
  const verifyEmail = useCallback((token: string) => client.verifyEmail(token), [client]);
  const resetPassword = useCallback(
    (token: string, password: string) => client.resetPassword(token, password),
    [client],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      applySession(await client.changePassword(currentPassword, newPassword));
    },
    [client, applySession],
  );

  // Referentially stable context value — consumers only re-render when the
  // session/loading state actually changes, not on every provider render.
  const value = useMemo(
    () => ({
      session,
      isLoading,
      signIn,
      signInWithGoogle,
      signUp,
      signOut,
      forgotPassword,
      verifyEmail,
      resetPassword,
      changePassword,
    }),
    [
      session,
      isLoading,
      signIn,
      signInWithGoogle,
      signUp,
      signOut,
      forgotPassword,
      verifyEmail,
      resetPassword,
      changePassword,
    ],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

/** The signed-in session and the sign-in/out actions, for screens. */
export function useAuth(): AuthContextValue {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
