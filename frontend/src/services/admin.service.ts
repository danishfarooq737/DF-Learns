import { apiRequest } from '@/lib/api-client';
import type {
  AdminUserListResponse,
  AuditLogListResponse,
  AuthUser,
  UserRole,
} from '@/types/api';

export interface AdminUserListParams {
  q?: string;
  role?: UserRole;
  status?: 'active' | 'suspended';
  page?: number;
  limit?: number;
}

export interface AuditLogListParams {
  actor?: string;
  action?: string;
  targetType?: string;
  targetId?: string;
  page?: number;
  limit?: number;
}

/** Builds a query string, skipping undefined/null values. */
function buildQueryString<T extends object>(params: T): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      searchParams.set(key, String(value));
    }
  }
  const queryString = searchParams.toString();
  return queryString === '' ? '' : `?${queryString}`;
}

/** GET /api/v1/admin/users — paginated, filterable by role/status/search (admin only). */
export async function listAdminUsers(
  params: AdminUserListParams,
): Promise<AdminUserListResponse> {
  return apiRequest<AdminUserListResponse>(`/admin/users${buildQueryString(params)}`);
}

/** GET /api/v1/admin/users/:userId — one user, safe shape only (admin only). */
export async function getAdminUser(userId: string): Promise<AuthUser> {
  return apiRequest<AuthUser>(`/admin/users/${userId}`);
}

/** PATCH /api/v1/admin/users/:userId/role — changes a user's role (admin only). */
export async function changeUserRole(userId: string, role: UserRole): Promise<AuthUser> {
  return apiRequest<AuthUser>(`/admin/users/${userId}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
}

/** PATCH /api/v1/admin/users/:userId/status — suspends or reactivates a user (admin only). */
export async function changeUserStatus(
  userId: string,
  status: 'active' | 'suspended',
): Promise<AuthUser> {
  return apiRequest<AuthUser>(`/admin/users/${userId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

/** GET /api/v1/admin/audit-logs — append-only admin action trail (admin only). */
export async function listAuditLogs(
  params: AuditLogListParams,
): Promise<AuditLogListResponse> {
  return apiRequest<AuditLogListResponse>(`/admin/audit-logs${buildQueryString(params)}`);
}
