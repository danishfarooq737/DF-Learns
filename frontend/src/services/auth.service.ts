import { apiRequest } from '@/lib/api-client';
import { refreshAccessToken } from '@/lib/auth-token';
import type { AuthUser } from '@/types/api';

export interface LoginInput {
  email: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  csrfToken: string;
  user: AuthUser;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export interface RegisterResponse {
  email: string;
  emailVerificationRequired: boolean;
}

export interface ChangePasswordInput {
  currentPassword: string;
  password: string;
  confirmPassword: string;
}

export interface UpdateProfileInput {
  name?: string;
  bio?: string;
  avatarUrl?: string;
}

/** POST /api/v1/auth/login — returns the access token, CSRF token and user. */
export async function loginUser(input: LoginInput): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** POST /api/v1/auth/google — signs in (or registers) with a Google ID token. */
export async function loginWithGoogle(idToken: string): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ idToken }),
  });
}

/** POST /api/v1/auth/register — creates a student account. */
export async function registerUser(input: RegisterInput): Promise<RegisterResponse> {
  return apiRequest<RegisterResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** POST /api/v1/auth/logout — revokes the refresh token. */
export async function logoutUser(): Promise<{ loggedOut: boolean }> {
  return apiRequest<{ loggedOut: boolean }>('/auth/logout', { method: 'POST' });
}

/** GET /api/v1/auth/me — the authenticated user's public profile. */
export async function getCurrentUser(): Promise<AuthUser> {
  const { user } = await apiRequest<{ user: AuthUser }>('/auth/me');
  return user;
}

/** POST /api/v1/auth/verify-email — verifies an email address from a link token. */
export async function verifyEmail(token: string): Promise<{ user: AuthUser }> {
  return apiRequest<{ user: AuthUser }>('/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
}

/** POST /api/v1/auth/resend-verification — re-sends the verification email. */
export async function resendVerificationEmail(email: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/auth/resend-verification', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

/** POST /api/v1/auth/forgot-password — starts a password reset (generic response). */
export async function forgotPassword(email: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

/** POST /api/v1/auth/reset-password — completes a password reset from a link token. */
export async function resetPassword(token: string, password: string, confirmPassword: string): Promise<{ user: AuthUser }> {
  return apiRequest<{ user: AuthUser }>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, password, confirmPassword }),
  });
}

/** POST /api/v1/auth/change-password — changes the password, revokes other sessions. */
export async function changePassword(input: ChangePasswordInput): Promise<{ user: AuthUser }> {
  return apiRequest<{ user: AuthUser }>('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** PATCH /api/v1/auth/profile — updates the display profile. */
export async function updateProfile(input: UpdateProfileInput): Promise<{ user: AuthUser }> {
  return apiRequest<{ user: AuthUser }>('/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/**
 * Restores a session on app load: silently refreshes via the HttpOnly
 * cookie, then loads the current user. Returns null when there is no
 * usable session — the user simply stays signed out.
 */
export async function restoreSession(): Promise<AuthUser | null> {
  const refreshedSession = await refreshAccessToken();
  if (refreshedSession === null) {
    return null;
  }
  try {
    return await getCurrentUser();
  } catch {
    return null;
  }
}
