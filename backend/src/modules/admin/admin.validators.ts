import { z } from 'zod';
import { isObjectId } from '../../utils/ids';
import { AUDIT_ACTIONS, AUDIT_TARGET_TYPES } from '../audit/auditLog.model';

/**
 * Zod schemas for the admin user-management and audit-log endpoints.
 * Validation runs in middleware before any business logic, so services
 * only ever receive valid data. (The role enum is written out as a
 * literal tuple: USER_ROLES is a readonly array, which z.enum rejects.)
 */

export const adminUserListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  role: z.enum(['student', 'instructor', 'admin']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

/** A role change carries exactly one field: the new role. */
export const changeUserRoleSchema = z
  .object({ role: z.enum(['student', 'instructor', 'admin']) })
  .strict();

/** A status change carries exactly one field: the new status. */
export const changeUserStatusSchema = z
  .object({ status: z.enum(['active', 'suspended']) })
  .strict();

export const auditLogListQuerySchema = z.object({
  actor: z
    .string()
    .refine((value) => isObjectId(value), 'Actor must be a valid id')
    .optional(),
  action: z.enum(AUDIT_ACTIONS).optional(),
  targetType: z.enum(AUDIT_TARGET_TYPES).optional(),
  targetId: z
    .string()
    .refine((value) => isObjectId(value), 'Target must be a valid id')
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export type AdminUserListQuery = z.infer<typeof adminUserListQuerySchema>;
export type ChangeUserRoleInput = z.infer<typeof changeUserRoleSchema>;
export type ChangeUserStatusInput = z.infer<typeof changeUserStatusSchema>;
export type AuditLogListQuery = z.infer<typeof auditLogListQuerySchema>;
