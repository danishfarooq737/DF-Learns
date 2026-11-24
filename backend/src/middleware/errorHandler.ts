import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/appError';
import { sendError } from '../utils/apiResponse';
import { logger } from '../utils/logger';

/**
 * Central error handler. Must be the last middleware registered.
 * - AppError: expected operational failure, reported as-is.
 * - ZodError: request validation failure, reported as VALIDATION_ERROR
 *   with field-level detail (never the raw Zod internals).
 * - Body-parser SyntaxError: malformed JSON body, reported as a 400
 *   VALIDATION_ERROR (not a 500 — the request itself is bad).
 * - Anything else: programming error. Logged with the stack, reported to
 *   the client only as a generic INTERNAL_ERROR — internals never leak.
 */
/**
 * True when the error is body-parser rejecting a malformed JSON body:
 * a SyntaxError with type 'entity.parse.failed' and a 400 status.
 * Without this mapping the client gets a misleading 500 for a bad
 * request body.
 */
function isBodyParseError(error: unknown): boolean {
  if (!(error instanceof SyntaxError)) {
    return false;
  }
  const candidate = error as { type?: unknown; status?: unknown };
  return candidate.type === 'entity.parse.failed' && candidate.status === 400;
}

export function errorHandler(
  error: unknown,
  request: Request,
  response: Response,
  // NextFunction is required by Express to recognise this as an error handler.
  _next: NextFunction,
): void {
  const requestLog = request.log ?? logger;

  if (error instanceof AppError) {
    requestLog.warn({ code: error.code, statusCode: error.statusCode }, error.message);
    sendError(response, error.statusCode, error.code, error.message, error.details);
    return;
  }

  if (error instanceof ZodError) {
    const fieldDetails = error.issues.reduce<Record<string, string>>((accumulator, issue) => {
      accumulator[issue.path.join('.')] = issue.message;
      return accumulator;
    }, {});
    requestLog.warn({ fieldDetails }, 'Request validation failed');
    sendError(response, 400, 'VALIDATION_ERROR', 'The request could not be processed', fieldDetails);
    return;
  }

  if (isBodyParseError(error)) {
    requestLog.warn('Request body is not valid JSON');
    sendError(response, 400, 'VALIDATION_ERROR', 'The request body is not valid JSON');
    return;
  }

  requestLog.error({ error }, 'Unhandled error');
  sendError(response, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
}
