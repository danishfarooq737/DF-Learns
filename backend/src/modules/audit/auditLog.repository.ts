import mongoose from 'mongoose';
import {
  AuditLogModel,
  type AuditAction,
  type AuditLogDocument,
  type AuditTargetType,
  type LeanPopulatedAuditLog,
} from './auditLog.model';

/**
 * Data access for audit logs. Rows are written once and never updated
 * or deleted — there is deliberately no update/delete function here.
 */

export async function createAuditLog(attributes: {
  actor: mongoose.Types.ObjectId;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: mongoose.Types.ObjectId;
  details?: Record<string, unknown> | undefined;
}): Promise<AuditLogDocument> {
  const auditLog = new AuditLogModel(attributes);
  await auditLog.save();
  return auditLog;
}

export interface AuditLogListFilters {
  actor?: string | undefined;
  action?: AuditAction | undefined;
  targetType?: AuditTargetType | undefined;
  targetId?: string | undefined;
}

function buildListFilter(filters: AuditLogListFilters): Record<string, unknown> {
  const queryFilter: Record<string, unknown> = {};
  if (filters.actor !== undefined) {
    queryFilter.actor = new mongoose.Types.ObjectId(filters.actor);
  }
  if (filters.action !== undefined) {
    queryFilter.action = filters.action;
  }
  if (filters.targetType !== undefined) {
    queryFilter.targetType = filters.targetType;
  }
  if (filters.targetId !== undefined) {
    queryFilter.targetId = new mongoose.Types.ObjectId(filters.targetId);
  }
  return queryFilter;
}

/** Audit logs, newest first, with the actor populated. */
export async function listAuditLogs(
  filters: AuditLogListFilters,
  skip: number,
  limit: number,
): Promise<LeanPopulatedAuditLog[]> {
  const auditLogs = await AuditLogModel.find(buildListFilter(filters))
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .populate('actor', 'name email')
    .lean()
    .exec();
  return auditLogs as unknown as LeanPopulatedAuditLog[];
}

export async function countAuditLogs(filters: AuditLogListFilters): Promise<number> {
  return AuditLogModel.countDocuments(buildListFilter(filters)).exec();
}
