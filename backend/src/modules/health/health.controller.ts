import type { Request, Response } from 'express';
import { sendError, sendSuccess } from '../../utils/apiResponse';
import { getHealthStatus, getReadinessStatus } from './health.service';

/** GET /api/v1/health — liveness probe. Always 200 while the process is running. */
export function getHealth(_request: Request, response: Response): void {
  sendSuccess(response, 200, getHealthStatus(), 'Service is healthy');
}

/**
 * GET /api/v1/health/ready — readiness probe. 200 only when MongoDB is
 * connected; otherwise 503 with the failing check, so orchestrators and
 * load balancers do not send traffic to a server that cannot serve it.
 */
export function getReadiness(_request: Request, response: Response): void {
  const readiness = getReadinessStatus();
  if (readiness.status === 'ready') {
    sendSuccess(response, 200, readiness, 'Service is ready');
    return;
  }
  sendError(response, 503, 'SERVICE_UNAVAILABLE', 'Service is not ready', {
    status: readiness.status,
    checks: readiness.checks,
  });
}
