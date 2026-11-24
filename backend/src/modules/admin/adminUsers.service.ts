import mongoose from 'mongoose';
import {
  conflictError,
  forbiddenError,
  notFoundError,
} from '../../utils/appError';
import { assertObjectId } from '../../utils/ids';
import {
  buildPaginationMeta,
  buildPaginationParams,
  type PaginationMeta,
} from '../../utils/pagination';
import { revokeAllRefreshTokensForUser } from '../auth/refreshToken.repository';
import { recordAuditLog } from '../audit/auditLog.service';
import {
  findUserById,
  saveUser,
} from '../users/user.repository';
import {
  toSafeUser,
  UserModel,
  type SafeUser,
  type UserDocument,
  type UserRole,
  type UserStatus,
} from '../users/user.model';
import type {
  AdminUserListQuery,
  ChangeUserRoleInput,
  ChangeUserStatusInput,
} from './admin.validators';

/**
 * Admin user management (brief §8). Rules, decided and documented here
 * (see docs/api-documentation.md):
 * - An admin may never change their own role or status — self-demotion
 *   or self-suspension would lock the actor out of the admin panel.
 * - Demoting or suspending an admin is refused with 409 when no other
 *   ACTIVE admin would remain — the platform must always keep at least
 *   one admin who can log in.
 * - Suspending a user revokes all their refresh tokens, so an existing
 *   session cannot silently refresh back in. (The authenticate
 *   middleware already denies suspended accounts on every request,
 *   because it reads the status from the database.)
 * - Every change writes an audit log entry (actor, action, target,
 *   previous/new values) — see modules/audit.
 */

export interface AdminUserListView {
  users: SafeUser[];
  pagination: PaginationMeta;
}

/** Escapes user input before it is used inside a RegExp (search). */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Counts active admins, optionally excluding one user (the target of a change). */
async function countActiveAdmins(excludingUserId?: string): Promise<number> {
  const filter: Record<string, unknown> = { role: 'admin', status: 'active' };
  if (excludingUserId !== undefined) {
    filter._id = { $ne: new mongoose.Types.ObjectId(excludingUserId) };
  }
  return UserModel.countDocuments(filter).exec();
}

/** Loads a user or 404s. Invalid ids are 404s, never 500s. */
async function loadUserOrThrow(userId: string): Promise<UserDocument> {
  const user = await findUserById(assertObjectId(userId, 'User'));
  if (user === null) {
    throw notFoundError('User');
  }
  return user;
}

/** GET /api/v1/admin/users — paginated, filterable by role/status/search. */
export async function listAdminUsers(
  query: AdminUserListQuery,
): Promise<AdminUserListView> {
  const pagination = buildPaginationParams(query.page, query.limit);
  const filter: Record<string, unknown> = {};
  if (query.role !== undefined) {
    filter.role = query.role;
  }
  if (query.status !== undefined) {
    filter.status = query.status;
  }
  if (query.q !== undefined && query.q !== '') {
    const searchPattern = new RegExp(escapeRegExp(query.q), 'i');
    filter.$or = [{ name: searchPattern }, { email: searchPattern }];
  }
  const [users, totalItems] = await Promise.all([
    UserModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .exec(),
    UserModel.countDocuments(filter).exec(),
  ]);
  return {
    users: users.map((user) => toSafeUser(user)),
    pagination: buildPaginationMeta(totalItems, pagination),
  };
}

/** GET /api/v1/admin/users/:userId — one user, safe shape only. */
export async function getAdminUser(userId: string): Promise<SafeUser> {
  const user = await loadUserOrThrow(userId);
  return toSafeUser(user);
}

/**
 * PATCH /api/v1/admin/users/:userId/role — changes a user's role.
 * The admin may not change their own role, and may not demote the last
 * active admin.
 */
export async function changeUserRole(
  adminId: string,
  userId: string,
  input: ChangeUserRoleInput,
): Promise<SafeUser> {
  const target = await loadUserOrThrow(userId);
  if (target.id === adminId) {
    throw forbiddenError('You cannot change your own role');
  }
  const newRole: UserRole = input.role;
  if (target.role === newRole) {
    throw conflictError('This user already has this role');
  }
  if (target.role === 'admin' && newRole !== 'admin') {
    const remainingAdmins = await countActiveAdmins(target.id as string);
    if (remainingAdmins === 0) {
      throw conflictError('Cannot demote the last active admin');
    }
  }
  const previousRole = target.role;
  target.role = newRole;
  await saveUser(target);
  await recordAuditLog({
    actorId: adminId,
    action: 'user.role_changed',
    targetType: 'user',
    targetId: target.id as string,
    details: { previousRole, newRole },
  });
  return toSafeUser(target);
}

/**
 * PATCH /api/v1/admin/users/:userId/status — suspends or reactivates a
 * user. The admin may not change their own status, and may not suspend
 * the last active admin. Suspension revokes the user's refresh tokens.
 */
export async function changeUserStatus(
  adminId: string,
  userId: string,
  input: ChangeUserStatusInput,
): Promise<SafeUser> {
  const target = await loadUserOrThrow(userId);
  if (target.id === adminId) {
    throw forbiddenError('You cannot change your own status');
  }
  const newStatus: UserStatus = input.status;
  if (target.status === newStatus) {
    throw conflictError(`This user is already ${newStatus}`);
  }
  if (target.role === 'admin' && newStatus === 'suspended') {
    const remainingAdmins = await countActiveAdmins(target.id as string);
    if (remainingAdmins === 0) {
      throw conflictError('Cannot suspend the last active admin');
    }
  }
  const previousStatus = target.status;
  target.status = newStatus;
  await saveUser(target);
  if (newStatus === 'suspended') {
    await revokeAllRefreshTokensForUser(target.id as string);
  }
  await recordAuditLog({
    actorId: adminId,
    action: newStatus === 'suspended' ? 'user.suspended' : 'user.reactivated',
    targetType: 'user',
    targetId: target.id as string,
    details: { previousStatus, newStatus },
  });
  return toSafeUser(target);
}
