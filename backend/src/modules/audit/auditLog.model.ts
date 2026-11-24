import mongoose, { type HydratedDocument, Schema } from 'mongoose';

/**
 * Audit actions (brief §8). Only admin actions are audited — course
 * approve/reject decisions and user role/status changes. Certificate
 * issuance, notifications and AI usage are NOT audit events; they have
 * their own models and endpoints.
 */
export const AUDIT_ACTIONS = [
  'user.role_changed',
  'user.suspended',
  'user.reactivated',
  'course.approved',
  'course.rejected',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_TARGET_TYPES = ['user', 'course'] as const;

export type AuditTargetType = (typeof AUDIT_TARGET_TYPES)[number];

export interface AuditLogAttributes {
  /** The admin who performed the action. */
  actor: mongoose.Types.ObjectId;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: mongoose.Types.ObjectId;
  /** Free-form facts about the change (previous/new values, reason). */
  details?: Record<string, unknown> | undefined;
}

export interface AuditLogDocument extends AuditLogAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type AuditLogModel = mongoose.Model<AuditLogDocument>;

/** The public shape of an audit log entry, with the actor identified. */
export interface AuditLogView {
  id: string;
  actor: { id: string; name: string; email: string };
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: string;
  details?: Record<string, unknown>;
  createdAt: string;
}

/** A lean audit log row with the actor populated (for view building). */
export interface LeanPopulatedAuditLog {
  _id: mongoose.Types.ObjectId;
  actor: { _id: mongoose.Types.ObjectId; name: string; email: string };
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: mongoose.Types.ObjectId;
  details?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const auditLogSchema = new Schema<AuditLogDocument, AuditLogModel>(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    targetType: { type: String, enum: AUDIT_TARGET_TYPES, required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },
    details: { type: Schema.Types.Mixed, required: false },
  },
  { timestamps: true },
);

/**
 * Audit logs are append-only: there is no update or delete endpoint and
 * no service function that mutates a row after it is written.
 */
/** The admin activity list, newest first. */
auditLogSchema.index({ actor: 1, createdAt: -1 });
/** Filtering by action (e.g. every role change). */
auditLogSchema.index({ action: 1, createdAt: -1 });
/** Everything that ever happened to one target (a user or a course). */
auditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });

export type AuditLogHydratedDocument = HydratedDocument<AuditLogDocument>;

export const AuditLogModel: AuditLogModel =
  (mongoose.models.AuditLog as AuditLogModel | undefined) ??
  mongoose.model<AuditLogDocument, AuditLogModel>('AuditLog', auditLogSchema);

/** Converts a lean populated audit log into its public shape. */
export function toAuditLogView(auditLog: LeanPopulatedAuditLog): AuditLogView {
  const view: AuditLogView = {
    id: auditLog._id.toString(),
    actor: {
      id: auditLog.actor._id.toString(),
      name: auditLog.actor.name,
      email: auditLog.actor.email,
    },
    action: auditLog.action,
    targetType: auditLog.targetType,
    targetId: auditLog.targetId.toString(),
    createdAt: auditLog.createdAt.toISOString(),
  };
  if (auditLog.details !== undefined) {
    view.details = auditLog.details;
  }
  return view;
}
