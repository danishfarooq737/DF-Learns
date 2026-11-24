export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'SERVICE_UNAVAILABLE'
  | 'AI_NOT_CONFIGURED'
  | 'AI_INVALID_RESPONSE'
  | 'BAD_GATEWAY'
  | 'INTERNAL_ERROR';

/**
 * Operational error with an HTTP status and a stable machine-readable code.
 * Only AppError instances are treated as expected failures; anything else
 * is a programming error and is reported as INTERNAL_ERROR without leaking
 * internals to the client.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details: Record<string, unknown> | undefined;
  public readonly isOperational: boolean;

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function badRequestError(message: string, details?: Record<string, unknown>): AppError {
  return new AppError(400, 'VALIDATION_ERROR', message, details);
}

export function notFoundError(resource: string): AppError {
  return new AppError(404, 'NOT_FOUND', `${resource} was not found`);
}

export function unauthorizedError(message = 'Authentication is required'): AppError {
  return new AppError(401, 'UNAUTHORIZED', message);
}

export function forbiddenError(message = 'You do not have permission to perform this action'): AppError {
  return new AppError(403, 'FORBIDDEN', message);
}

export function conflictError(
  message: string,
  details?: Record<string, unknown>,
): AppError {
  return new AppError(409, 'CONFLICT', message, details);
}

export function serviceUnavailableError(
  message: string,
  details?: Record<string, unknown>,
): AppError {
  return new AppError(503, 'SERVICE_UNAVAILABLE', message, details);
}

/** 503 — an AI feature was called but no AI provider is configured (no API key). */
export function aiNotConfiguredError(): AppError {
  return new AppError(
    503,
    'AI_NOT_CONFIGURED',
    'AI features are not configured on this server — set AI_API_KEY to enable them',
  );
}

/** 502 — the AI provider returned output that failed strict schema validation. */
export function aiInvalidResponseError(details?: Record<string, unknown>): AppError {
  return new AppError(
    502,
    'AI_INVALID_RESPONSE',
    'The AI provider returned output that could not be validated — nothing was saved',
    details,
  );
}

/** 502 — the AI provider call itself failed (network, auth, or provider error). */
export function badGatewayError(message: string): AppError {
  return new AppError(502, 'BAD_GATEWAY', message);
}
