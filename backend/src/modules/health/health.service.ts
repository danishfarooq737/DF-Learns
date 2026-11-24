import { getDatabaseStatus, type DatabaseStatus } from '../../database/connection';

export interface HealthStatus {
  status: 'ok';
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface ReadinessStatus {
  status: 'ready' | 'not_ready';
  checks: {
    database: DatabaseStatus;
  };
}

/** Liveness data: the process is up and answering requests. Does not depend on the database. */
export function getHealthStatus(): HealthStatus {
  return {
    status: 'ok',
    service: 'df-learn-api',
    version: process.env.npm_package_version ?? '0.1.0',
    environment: process.env.NODE_ENV ?? 'development',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  };
}

/** Readiness data: true only when the database dependency is actually connected. */
export function getReadinessStatus(): ReadinessStatus {
  const databaseStatus = getDatabaseStatus();
  return {
    status: databaseStatus === 'connected' ? 'ready' : 'not_ready',
    checks: { database: databaseStatus },
  };
}
