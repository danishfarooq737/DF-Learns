import { API_BASE_URL } from './api-base';
import {
  getAccessToken,
  getCsrfToken,
  readCsrfTokenFromCookie,
  refreshAccessToken,
} from './auth-token';

export interface ApiSuccessBody<T> {
  success: true;
  data: T;
  message: string;
}

export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as { success?: unknown; error?: unknown };
  if (candidate.success !== false || typeof candidate.error !== 'object' || candidate.error === null) {
    return false;
  }
  const errorPart = candidate.error as { code?: unknown; message?: unknown };
  return typeof errorPart.code === 'string' && typeof errorPart.message === 'string';
}

/** Error thrown for non-2xx API responses. Carries the backend error code. */
export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

async function fetchWithAuth(path: string, options: RequestInit): Promise<Response> {
  const accessToken = getAccessToken();
  const csrfToken = getCsrfToken() ?? readCsrfTokenFromCookie();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string> | undefined) ?? {}),
  };
  if (accessToken !== null) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  if (csrfToken !== null && options.method !== undefined && options.method !== 'GET') {
    headers['x-csrf-token'] = csrfToken;
  }
  return fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });
}

/**
 * Performs a JSON request against the API and returns the typed `data`
 * payload. Throws ApiError for error responses and for unparseable bodies.
 * On a 401 (and only once per call, never for auth endpoints themselves)
 * it silently refreshes the session and retries — so an expired access
 * token does not log the user out mid-task.
 */
export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retryOnUnauthorized = true,
): Promise<T> {
  const response = await fetchWithAuth(path, options);
  const body: unknown = await response.json().catch(() => null);

  if (response.status === 401 && retryOnUnauthorized && !path.startsWith('/auth/')) {
    const refreshedSession = await refreshAccessToken();
    if (refreshedSession !== null) {
      return apiRequest<T>(path, options, false);
    }
  }

  if (!response.ok) {
    if (isErrorBody(body)) {
      throw new ApiError(response.status, body.error.code, body.error.message);
    }
    throw new ApiError(response.status, 'UNKNOWN_ERROR', 'The request failed');
  }

  const successBody = body as ApiSuccessBody<T>;
  return successBody.data;
}

/**
 * Downloads a non-JSON response (a PDF) with the same auth + silent
 * refresh behaviour as apiRequest. Throws ApiError for error responses.
 */
export async function apiDownload(
  path: string,
  retryOnUnauthorized = true,
): Promise<Blob> {
  const response = await fetchWithAuth(path, {});
  if (response.status === 401 && retryOnUnauthorized && !path.startsWith('/auth/')) {
    const refreshedSession = await refreshAccessToken();
    if (refreshedSession !== null) {
      return apiDownload(path, false);
    }
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    if (isErrorBody(body)) {
      throw new ApiError(response.status, body.error.code, body.error.message);
    }
    throw new ApiError(response.status, 'UNKNOWN_ERROR', 'The download failed');
  }
  return response.blob();
}
