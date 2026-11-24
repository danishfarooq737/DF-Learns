import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { AuthProvider } from '@/features/auth/auth-context';
import { ProtectedRoute } from '@/features/auth/ProtectedRoute';
import { SignInPage } from '@/pages/auth/SignInPage';

/**
 * Auth UI tests. The backend is replaced by a stubbed fetch so these tests
 * prove the forms, validation, error display and route guard — not the API.
 */

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init)),
  );
}

function unauthenticatedFetch(): void {
  stubFetch((url) => {
    if (url.includes('/auth/refresh')) {
      return jsonResponse(401, {
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Invalid or expired refresh token' },
      });
    }
    return jsonResponse(401, {
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authentication is required' },
    });
  });
}

function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

/** Renders the current pathname so a redirect can be asserted without a data router. */
function LocationDisplay(): ReactElement {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

beforeEach(() => {
  document.cookie = 'df_csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SignInPage', () => {
  it('shows inline validation errors when submitted empty', async () => {
    unauthenticatedFetch();
    render(
      <MemoryRouter initialEntries={['/auth/sign-in']}>
        <QueryClientProvider client={createTestQueryClient()}>
          <AuthProvider>
            <SignInPage />
          </AuthProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
  });

  it('shows the backend error message when login fails', async () => {
    stubFetch((url) => {
      if (url.includes('/auth/refresh')) {
        return jsonResponse(401, {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Invalid or expired refresh token' },
        });
      }
      if (url.includes('/auth/login')) {
        return jsonResponse(401, {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' },
        });
      }
      return jsonResponse(404, {
        success: false,
        error: { code: 'NOT_FOUND', message: 'Not found' },
      });
    });
    render(
      <MemoryRouter initialEntries={['/auth/sign-in']}>
        <QueryClientProvider client={createTestQueryClient()}>
          <AuthProvider>
            <SignInPage />
          </AuthProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'student@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'WrongPass1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });
});

describe('ProtectedRoute', () => {
  it('redirects unauthenticated users to the sign-in page', async () => {
    unauthenticatedFetch();

    render(
      <MemoryRouter initialEntries={['/']}>
        <QueryClientProvider client={createTestQueryClient()}>
          <AuthProvider>
            <LocationDisplay />
            <ProtectedRoute>
              <div>Secret content</div>
            </ProtectedRoute>
          </AuthProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent('/auth/sign-in');
    });
    expect(screen.queryByText('Secret content')).not.toBeInTheDocument();
  });
});
