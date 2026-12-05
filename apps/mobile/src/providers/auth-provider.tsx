import {
  createContext,
  useCallback,
  use,
  useEffect,
  useMemo,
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

  // Query keys do not name the account, so what one person fetched must not be
  // there for the next to sign in on this phone.
  useEffect(() => {
    if (!isLoading && session === null) queryClient.clear();
  }, [isLoading, session, queryClient]);

  useEffect(() => {
    let cancelled = false;
    // Subscribed before the first read, so a refresh that ends the session (401)
    // while the store loads still signs the app out.
    const unsubscribe = client.onAuthChange(setSession);

    const init = async () => {
      try {
        const stored = await client.getSession();
        if (!cancelled) setSession(stored);
      } catch {
        if (!cancelled) setSession(null);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void init();
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [client]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setSession(await client.signIn(email, password));
    },
    [client],
  );

  const signInWithGoogle = useCallback(
    async (idToken: string) => {
      setSession(await client.signInWithGoogle(idToken));
    },
    [client],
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
      await client.signOut();
      forgetSignedOutAccount(options);
      setSession(null);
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
      setSession(await client.changePassword(currentPassword, newPassword));
    },
    [client],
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
