import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type pino from 'pino';
import { createRequestLogger } from '../utils/logger';

declare global {
  // Extends the Express request object so handlers and the error middleware
  // can access the request ID and its bound logger without prop drilling.
  namespace Express {
    interface Request {
      requestId: string;
      log: pino.Logger;
    }
  }
}

/**
 * Assigns a request ID (reuses the client's x-request-id when present,
 * otherwise generates a UUID), echoes it in the response header, and
 * attaches a child logger so every log line for this request is traceable.
 */
export function requestId(request: Request, response: Response, next: NextFunction): void {
  const incomingId = request.header('x-request-id');
  const assignedId = incomingId !== undefined && incomingId.trim() !== '' ? incomingId : randomUUID();
  request.requestId = assignedId;
  request.log = createRequestLogger(assignedId);
  response.setHeader('x-request-id', assignedId);
  next();
}
