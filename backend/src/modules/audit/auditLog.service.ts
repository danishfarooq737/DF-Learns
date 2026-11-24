import mongoose from 'mongoose';
import { logger } from '../../utils/logger';
import {
  buildPaginationMeta,
  buildPaginationParams,
  type PaginationMeta,
} from '../../utils/pagination';
import {
  toAuditLogView,
  type AuditAction,
  type AuditLogView,
  type AuditTargetType,
} from './auditLog.model';
import {
  countAuditLogs,
  createAuditLog as createAuditLogRecord,
  listAuditLogs as listAuditLogRecords,
  type AuditLogListFilters,
} from './auditLog.repository';

export interface AuditLogListView {
  auditLogs: AuditLogView[];
  pagination: PaginationMeta;
}

export interface AuditLogListQuery extends AuditLogListFilters {
  page: number;
  limit: number;
}

export interface RecordAuditLogInput {
  actorId: string;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: string;
  details?: Record<string, unknown> | undefined;
}

/**
 * Records one audit entry. Audit is a side effect of another operation
 * (a role change, a course decision), so a failure here must never
 * break the triggering operation: errors are logged and swallowed, and
 * the caller proceeds — the same pattern as notifyUser.
 */
export async function recordAuditLog(input: RecordAuditLogInput): Promise<void> {
  try {
    await createAuditLogRecord({
      actor: new mongoose.Types.ObjectId(input.actorId),
      action: input.action,
      targetType: input.targetType,
      targetId: new mongoose.Types.ObjectId(input.targetId),
      details: input.details,
    });
  } catch (error) {
    logger.warn(
      { error, actorId: input.actorId, action: input.action, targetId: input.targetId },
      'Audit log could not be recorded — the triggering operation still succeeded',
    );
  }
}

/** GET /api/v1/admin/audit-logs — admin only; newest first, filterable. */
export async function listAuditLogs(query: AuditLogListQuery): Promise<AuditLogListView> {
  const pagination = buildPaginationParams(query.page, query.limit);
  const filters: AuditLogListFilters = {
    actor: query.actor,
    action: query.action,
    targetType: query.targetType,
    targetId: query.targetId,
  };
  const [auditLogs, totalItems] = await Promise.all([
    listAuditLogRecords(filters, pagination.skip, pagination.limit),
    countAuditLogs(filters),
  ]);
  return {
    auditLogs: auditLogs.map((auditLog) => toAuditLogView(auditLog)),
    pagination: buildPaginationMeta(totalItems, pagination),
  };
}
