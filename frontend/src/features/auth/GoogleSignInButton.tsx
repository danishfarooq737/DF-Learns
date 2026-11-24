import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useAuth } from '@/features/auth/auth-context';
import { ApiError } from '@/lib/api-client';
import { getGoogleClientId, loadGoogleIdentityScript } from '@/lib/google-identity';

interface GoogleSignInButtonProps {
  /** Called after a successful Google sign-in, so the page can navigate. */
  onSuccess: () => void;
  /** Called with a user-facing message when Google sign-in fails. */
  onError: (message: string) => void;
}

/**
 * "Sign in with Google" button, rendered by Google Identity Services.
 * Renders nothing when no VITE_GOOGLE_CLIENT_ID is configured, so the
 * sign-in pages stay unchanged until Google sign-in is set up. The
 * button opens Google's account picker; the returned ID token goes to
 * POST /api/v1/auth/google, which verifies it and issues a DF Learn
 * session — the same session password login issues.
 */
export function GoogleSignInButton({ onSuccess, onError }: GoogleSignInButtonProps): ReactElement | null {
  const { loginWithGoogle } = useAuth();
  const buttonContainerRef = useRef<HTMLDivElement | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);
  const clientId = getGoogleClientId();

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    if (clientId === null) {
      return;
    }
    let cancelled = false;
    loadGoogleIdentityScript()
      .then(() => {
        if (cancelled) {
          return;
        }
        const googleAccounts = window.google?.accounts?.id;
        const container = buttonContainerRef.current;
        if (googleAccounts === undefined || container === null) {
          setLoadFailed(true);
          return;
        }
        googleAccounts.initialize({
          client_id: clientId,
          callback: (response) => {
            void loginWithGoogle(response.credential)
              .then(() => onSuccessRef.current())
              .catch((error: unknown) => {
                onErrorRef.current(
                  error instanceof ApiError
                    ? error.message
                    : 'Google sign-in failed. Please try again.',
                );
              });
          },
        });
        container.replaceChildren();
        googleAccounts.renderButton(container, {
          theme: 'outline',
          size: 'large',
          width: container.clientWidth > 0 ? container.clientWidth : 320,
          text: 'signin_with',
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, loginWithGoogle]);

  if (clientId === null) {
    return null;
  }
  if (loadFailed) {
    return (
      <p className="text-center text-sm text-muted-foreground">
        Google sign-in is unavailable right now.
      </p>
    );
  }
  return <div ref={buttonContainerRef} className="flex justify-center" />;
}
