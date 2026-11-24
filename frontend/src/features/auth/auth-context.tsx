import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  clearSessionTokens,
  getAccessToken,
  setAccessToken,
  setCsrfToken,
} from '@/lib/auth-token';
import {
  getCurrentUser,
  loginUser,
  loginWithGoogle,
  logoutUser,
  restoreSession,
  type LoginInput,
  type LoginResponse,
} from '@/services/auth.service';
import type { AuthUser } from '@/types/api';

export interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  /** True while the session is being restored or the user is loading. */
  isLoading: boolean;
  login: (input: LoginInput) => Promise<void>;
  /** Signs in (or registers) with a Google ID token, like `login`. */
  loginWithGoogle: (idToken: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Owns the session. The access token lives in memory (see lib/auth-token);
 * this provider mirrors it in state, restores the session once on load via
 * the HttpOnly refresh cookie, and keeps the current user in TanStack Query.
 */
export function AuthProvider({ children }: { children: ReactNode }): ReactElement {
  const queryClient = useQueryClient();
  const [accessToken, setAccessTokenState] = useState<string | null>(() => getAccessToken());
  const [isRestoring, setIsRestoring] = useState(accessToken === null);

  useEffect(() => {
    if (accessToken !== null) {
      setIsRestoring(false);
      return;
    }
    let cancelled = false;
    void restoreSession()
      .then((restoredUser) => {
        if (cancelled) {
          return;
        }
        if (restoredUser !== null) {
          setAccessTokenState(getAccessToken());
          queryClient.setQueryData(['auth', 'me'], restoredUser);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsRestoring(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, queryClient]);

  const currentUserQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: getCurrentUser,
    enabled: accessToken !== null,
    retry: false,
  });

  const value = useMemo<AuthContextValue>(() => {
    const storeSession = (session: LoginResponse): void => {
      setAccessToken(session.accessToken);
      setCsrfToken(session.csrfToken);
      setAccessTokenState(session.accessToken);
      queryClient.setQueryData(['auth', 'me'], session.user);
    };

    const login = async (input: LoginInput): Promise<void> => {
      storeSession(await loginUser(input));
    };

    const loginWithGoogleAccount = async (idToken: string): Promise<void> => {
      storeSession(await loginWithGoogle(idToken));
    };

    const logout = async (): Promise<void> => {
      try {
        await logoutUser();
      } catch {
        // Logout is best-effort: even if the request fails, clear the
        // local session so the user is signed out on this device.
      }
      clearSessionTokens();
      setAccessTokenState(null);
      queryClient.removeQueries({ queryKey: ['auth', 'me'] });
    };

    return {
      user: currentUserQuery.data ?? null,
      isAuthenticated: currentUserQuery.data !== undefined && currentUserQuery.data !== null,
      isLoading: isRestoring || (accessToken !== null && currentUserQuery.isPending),
      login,
      loginWithGoogle: loginWithGoogleAccount,
      logout,
    };
  }, [accessToken, currentUserQuery.data, currentUserQuery.isPending, isRestoring, queryClient]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Reads the auth context. Throws when used outside AuthProvider. */
export function useAuth(): AuthContextValue {
  const auth = useContext(AuthContext);
  if (auth === null) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return auth;
}
