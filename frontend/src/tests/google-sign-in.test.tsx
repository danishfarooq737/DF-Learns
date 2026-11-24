import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/features/auth/auth-context';
import { GoogleSignInButton } from '@/features/auth/GoogleSignInButton';
import type { GoogleCredentialResponse } from '@/types/google-identity';

/**
 * Google sign-in button tests. Google Identity Services is replaced by a
 * stubbed `window.google`, and the backend by a stubbed fetch — these
 * tests prove the button wiring, not Google's servers.
 */

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const googleUser = {
  id: 'user-1',
  name: 'Google User',
  email: 'google-user@example.com',
  role: 'student',
  emailVerified: true,
  status: 'active',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

function stubFetch(googleStatus: number): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/google')) {
        if (googleStatus !== 200) {
          return jsonResponse(googleStatus, {
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'Google sign-in failed. Please try again.' },
          });
        }
        return jsonResponse(200, {
          success: true,
          data: { accessToken: 'access-123', csrfToken: 'csrf-123', user: googleUser },
        });
      }
      if (url.includes('/auth/me')) {
        return jsonResponse(200, { success: true, data: { user: googleUser } });
      }
      return jsonResponse(401, {
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Invalid or expired refresh token' },
      });
    }),
  );
}

function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

interface GoogleStub {
  initialize: ReturnType<typeof vi.fn>;
  renderButton: ReturnType<typeof vi.fn>;
}

function stubGoogle(): GoogleStub {
  const googleStub: GoogleStub = {
    initialize: vi.fn(),
    renderButton: vi.fn(),
  };
  vi.stubGlobal('google', { accounts: { id: googleStub } });
  return googleStub;
}

function renderButton(onSuccess: () => void, onError: (message: string) => void): void {
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <AuthProvider>
        <GoogleSignInButton onSuccess={onSuccess} onError={onError} />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

function getInitializeCallback(googleStub: GoogleStub): (response: GoogleCredentialResponse) => void {
  const initializeCall = googleStub.initialize.mock.calls[0];
  expect(initializeCall).toBeDefined();
  const config = initializeCall?.[0] as
    | { callback: (response: GoogleCredentialResponse) => void }
    | undefined;
  expect(config?.callback).toBeDefined();
  return config?.callback as (response: GoogleCredentialResponse) => void;
}

beforeEach(() => {
  document.cookie = 'df_csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('GoogleSignInButton', () => {
  it('renders nothing when no Google client ID is configured', () => {
    renderButton(vi.fn(), vi.fn());

    expect(document.body.textContent?.trim()).toBe('');
  });

  it('initializes Google Identity Services and renders the Google button', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id.apps.googleusercontent.com');
    stubFetch(200);
    const googleStub = stubGoogle();
    renderButton(vi.fn(), vi.fn());

    await waitFor(() => {
      expect(googleStub.initialize).toHaveBeenCalledWith(
        expect.objectContaining({ client_id: 'test-client-id.apps.googleusercontent.com' }),
      );
      expect(googleStub.renderButton).toHaveBeenCalled();
    });
  });

  it('signs in with the Google credential and calls onSuccess', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id.apps.googleusercontent.com');
    stubFetch(200);
    const googleStub = stubGoogle();
    const onSuccess = vi.fn();
    const onError = vi.fn();
    renderButton(onSuccess, onError);

    await waitFor(() => expect(googleStub.initialize).toHaveBeenCalled());
    const callback = getInitializeCallback(googleStub);

    const fetchSpy = fetch as unknown as ReturnType<typeof vi.fn>;
    callback({ credential: 'google-id-token' });

    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(onError).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/auth/google'),
      expect.objectContaining({ body: JSON.stringify({ idToken: 'google-id-token' }) }),
    );
  });

  it('calls onError when the backend rejects the Google sign-in', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id.apps.googleusercontent.com');
    stubFetch(401);
    const googleStub = stubGoogle();
    const onSuccess = vi.fn();
    const onError = vi.fn();
    renderButton(onSuccess, onError);

    await waitFor(() => expect(googleStub.initialize).toHaveBeenCalled());
    const callback = getInitializeCallback(googleStub);
    callback({ credential: 'bad-google-id-token' });

    await waitFor(() =>
      expect(onError).toHaveBeenCalledWith('Google sign-in failed. Please try again.'),
    );
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
