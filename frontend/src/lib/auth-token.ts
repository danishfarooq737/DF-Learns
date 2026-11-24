import { API_BASE_URL } from './api-base';

/**
 * In-memory session token store. The access token lives only in memory —
 * never in localStorage — so a cross-site scripting flaw cannot steal a
 * long-lived credential. The refresh token lives in an HttpOnly cookie
 * managed by the backend. The CSRF token is mirrored here for convenience
 * and is also readable from its cookie.
 */

let accessToken: string | null = null;
let csrfToken: string | null = null;

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getCsrfToken(): string | null {
  return csrfToken;
}

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

export function clearSessionTokens(): void {
  accessToken = null;
  csrfToken = null;
}

/** Reads the CSRF token from its (non-HttpOnly) cookie, if present. */
export function readCsrfTokenFromCookie(): string | null {
  const cookieEntries = document.cookie.split(';');
  for (const entry of cookieEntries) {
    const [name, ...valueParts] = entry.trim().split('=');
    if (name === 'df_csrf_token') {
      return valueParts.join('=') || null;
    }
  }
  return null;
}

export interface RefreshedSession {
  accessToken: string;
  csrfToken: string;
}

/**
 * In-flight refresh promise. Concurrent 401s share one refresh instead of
 * racing each other: the backend rotates the CSRF token on every refresh,
 * so a second parallel refresh would arrive with a stale header and get a
 * 403 even though the session is valid.
 */
let refreshInFlight: Promise<RefreshedSession | null> | null = null;

/**
 * Silently refreshes the session using the HttpOnly refresh cookie.
 * Returns the new session, or null when there is no usable session.
 * Uses a raw fetch (not the api client) to avoid recursion.
 */
export async function refreshAccessToken(): Promise<RefreshedSession | null> {
  if (refreshInFlight !== null) {
    return refreshInFlight;
  }
  const currentCsrfToken = getCsrfToken() ?? readCsrfTokenFromCookie();
  if (currentCsrfToken === null) {
    // No session at all (logged out, or signed up but not logged in yet):
    // there is no CSRF token to send, so skip the call entirely instead of
    // hitting /auth/refresh and collecting a spurious 403.
    return null;
  }
  refreshInFlight = (async (): Promise<RefreshedSession | null> => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'x-csrf-token': currentCsrfToken },
      });
      if (!response.ok) {
        return null;
      }
      const body = (await response.json()) as {
        success: boolean;
        data?: { accessToken: string; csrfToken: string };
      };
      if (body.data === undefined) {
        return null;
      }
      setAccessToken(body.data.accessToken);
      setCsrfToken(body.data.csrfToken);
      return body.data;
    } catch {
      return null;
    }
  })();
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}
