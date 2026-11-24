import type { Response } from 'express';
import type { ErrorCode } from './appError';

export interface SuccessResponseBody<T> {
  success: true;
  data: T;
  message: string;
}

export interface ErrorResponseBody {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}

/** Sends a success response in the single canonical format used by every endpoint. */
export function sendSuccess<T>(
  response: Response,
  statusCode: number,
  data: T,
  message: string,
): void {
  const body: SuccessResponseBody<T> = { success: true, data, message };
  response.status(statusCode).json(body);
}

/** Sends an error response in the single canonical format. Never includes stack traces. */
export function sendError(
  response: Response,
  statusCode: number,
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>,
): void {
  const body: ErrorResponseBody = {
    success: false,
    error:
      details === undefined ? { code, message } : { code, message, details },
  };
  response.status(statusCode).json(body);
}
