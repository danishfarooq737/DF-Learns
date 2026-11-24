import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { validateBody, validateQuery } from '../../middleware/validate';
import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  changeRole,
  changeStatus,
  getUser,
  listAuditLogEntries,
  listUsers,
} from './admin.controller';
import {
  adminUserListQuerySchema,
  auditLogListQuerySchema,
  changeUserRoleSchema,
  changeUserStatusSchema,
} from './admin.validators';

export const adminRoutes = Router();

/**
 * GET /api/v1/admin/ping — RBAC proof route. Only admins reach it;
 * students and instructors receive 403, anonymous requests receive 401.
 */
adminRoutes.get(
  '/ping',
  asyncHandler(authenticate),
  requireRole('admin'),
  (request, response): void => {
    sendSuccess(
      response,
      200,
      { message: 'Admin access confirmed', user: request.user },
      'Admin access confirmed',
    );
  },
);

/** GET /api/v1/admin/users — every user, paginated and filterable. */
adminRoutes.get(
  '/users',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateQuery(adminUserListQuerySchema),
  asyncHandler(listUsers),
);

/** GET /api/v1/admin/users/:userId — one user, safe shape only. */
adminRoutes.get(
  '/users/:userId',
  asyncHandler(authenticate),
  requireRole('admin'),
  asyncHandler(getUser),
);

/** PATCH /api/v1/admin/users/:userId/role — changes a user's role. */
adminRoutes.patch(
  '/users/:userId/role',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateBody(changeUserRoleSchema),
  asyncHandler(changeRole),
);

/** PATCH /api/v1/admin/users/:userId/status — suspends or reactivates a user. */
adminRoutes.patch(
  '/users/:userId/status',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateBody(changeUserStatusSchema),
  asyncHandler(changeStatus),
);

/** GET /api/v1/admin/audit-logs — newest first, filterable. */
adminRoutes.get(
  '/audit-logs',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateQuery(auditLogListQuerySchema),
  asyncHandler(listAuditLogEntries),
);
