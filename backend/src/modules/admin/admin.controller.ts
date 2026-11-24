import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { requireAuthenticatedUserId } from '../../utils/requestUser';
import { listAuditLogs, type AuditLogListQuery } from '../audit/auditLog.service';
import {
  changeUserRole as changeUserRoleService,
  changeUserStatus as changeUserStatusService,
  getAdminUser as getAdminUserService,
  listAdminUsers,
} from './adminUsers.service';
import type {
  AdminUserListQuery,
  AuditLogListQuery as AdminAuditLogListQuery,
  ChangeUserRoleInput,
  ChangeUserStatusInput,
} from './admin.validators';

/** Reads the validated query from the request (set by validateQuery). */
function validatedQuery<T>(request: Request): T {
  return request.validatedQuery as T;
}

/** GET /api/v1/admin/users — paginated, filterable by role/status/search. */
export async function listUsers(request: Request, response: Response): Promise<void> {
  const query = validatedQuery<AdminUserListQuery>(request);
  const result = await listAdminUsers(query);
  sendSuccess(response, 200, result, 'Users retrieved');
}

/** GET /api/v1/admin/users/:userId — one user, safe shape only. */
export async function getUser(request: Request, response: Response): Promise<void> {
  const userId = request.params.userId as string;
  const user = await getAdminUserService(userId);
  sendSuccess(response, 200, user, 'User retrieved');
}

/** PATCH /api/v1/admin/users/:userId/role — changes a user's role. */
export async function changeRole(request: Request, response: Response): Promise<void> {
  const adminId = requireAuthenticatedUserId(request);
  const userId = request.params.userId as string;
  const input = request.body as ChangeUserRoleInput;
  const user = await changeUserRoleService(adminId, userId, input);
  sendSuccess(response, 200, user, 'User role updated');
}

/** PATCH /api/v1/admin/users/:userId/status — suspends or reactivates a user. */
export async function changeStatus(request: Request, response: Response): Promise<void> {
  const adminId = requireAuthenticatedUserId(request);
  const userId = request.params.userId as string;
  const input = request.body as ChangeUserStatusInput;
  const user = await changeUserStatusService(adminId, userId, input);
  sendSuccess(response, 200, user, 'User status updated');
}

/** GET /api/v1/admin/audit-logs — newest first, filterable. */
export async function listAuditLogEntries(
  request: Request,
  response: Response,
): Promise<void> {
  const query = validatedQuery<AdminAuditLogListQuery>(request);
  const auditQuery: AuditLogListQuery = {
    actor: query.actor,
    action: query.action,
    targetType: query.targetType,
    targetId: query.targetId,
    page: query.page,
    limit: query.limit,
  };
  const result = await listAuditLogs(auditQuery);
  sendSuccess(response, 200, result, 'Audit logs retrieved');
}
