import { apiRequest } from '@/lib/api-client';
import type { HealthStatus } from '@/types/api';

/** Fetches the backend liveness status (GET /api/v1/health). */
export function fetchHealthStatus(): Promise<HealthStatus> {
  return apiRequest<HealthStatus>('/health');
}
