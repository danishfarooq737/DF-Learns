import { useState, type ReactElement } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { ApiError } from '@/lib/api-client';
import { changeUserRole, changeUserStatus, listAdminUsers } from '@/services/admin.service';
import type { AuthUser, UserRole } from '@/types/api';

const ROLE_FILTERS: Array<{ value: '' | UserRole; label: string }> = [
  { value: '', label: 'All roles' },
  { value: 'student', label: 'Student' },
  { value: 'instructor', label: 'Instructor' },
  { value: 'admin', label: 'Admin' },
];

const STATUS_FILTERS: Array<{ value: '' | 'active' | 'suspended'; label: string }> = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
];

const ROLE_OPTIONS: UserRole[] = ['student', 'instructor', 'admin'];

/** The role change or suspend/activate action currently awaiting confirmation. */
type PendingAction =
  | { type: 'role'; user: AuthUser; newRole: UserRole }
  | { type: 'status'; user: AuthUser; newStatus: 'active' | 'suspended' }
  | null;

/**
 * Admin users: searchable, filterable table with role changes and
 * suspend/activate — every change goes through an accessible
 * ConfirmDialog, never the browser's confirm().
 */
export function AdminUsersPage(): ReactElement {
  const queryClient = useQueryClient();
  const [searchText, setSearchText] = useState('');
  const [roleFilter, setRoleFilter] = useState<'' | UserRole>('');
  const [statusFilter, setStatusFilter] = useState<'' | 'active' | 'suspended'>('');
  const [page, setPage] = useState(1);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const debouncedSearch = useDebouncedValue(searchText, 400);

  const usersQuery = useQuery({
    queryKey: ['admin', 'users', debouncedSearch, roleFilter, statusFilter, page],
    queryFn: () =>
      listAdminUsers({
        q: debouncedSearch === '' ? undefined : debouncedSearch,
        role: roleFilter === '' ? undefined : roleFilter,
        status: statusFilter === '' ? undefined : statusFilter,
        page,
        limit: 12,
      }),
    retry: false,
  });

  const roleMutation = useMutation({
    mutationFn: (action: { user: AuthUser; newRole: UserRole }) =>
      changeUserRole(action.user.id, action.newRole),
    onSuccess: async () => {
      setPendingAction(null);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (error: unknown) => {
      setActionError(
        error instanceof ApiError ? error.message : 'Could not change the role',
      );
    },
  });

  const statusMutation = useMutation({
    mutationFn: (action: { user: AuthUser; newStatus: 'active' | 'suspended' }) =>
      changeUserStatus(action.user.id, action.newStatus),
    onSuccess: async () => {
      setPendingAction(null);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (error: unknown) => {
      setActionError(
        error instanceof ApiError ? error.message : 'Could not change the status',
      );
    },
  });

  const users = usersQuery.data?.users ?? [];
  const pagination = usersQuery.data?.pagination;

  const confirmPendingAction = (): void => {
    if (pendingAction === null) {
      return;
    }
    if (pendingAction.type === 'role') {
      roleMutation.mutate({ user: pendingAction.user, newRole: pendingAction.newRole });
    } else {
      statusMutation.mutate({ user: pendingAction.user, newStatus: pendingAction.newStatus });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Users</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage roles and account status. You cannot change your own role or suspend yourself —
          and the last active admin can never be demoted or suspended.
        </p>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <Input
          type="search"
          placeholder="Search by name or email…"
          aria-label="Search users"
          value={searchText}
          onChange={(event) => {
            setPage(1);
            setSearchText(event.target.value);
          }}
          className="flex-1"
        />
        <select
          aria-label="Filter by role"
          value={roleFilter}
          onChange={(event) => {
            setPage(1);
            setRoleFilter(event.target.value as '' | UserRole);
          }}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        >
          {ROLE_FILTERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(event) => {
            setPage(1);
            setStatusFilter(event.target.value as '' | 'active' | 'suspended');
          }}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        >
          {STATUS_FILTERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {actionError !== null ? (
        <p role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm">
          {actionError}
        </p>
      ) : null}

      {usersQuery.isPending ? (
        <div className="space-y-3" aria-label="Loading users">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-16 w-full" />
          ))}
        </div>
      ) : usersQuery.isError ? (
        <EmptyState
          icon={ShieldCheck}
          title="Could not load users"
          description="Something went wrong. Please try again."
          action={<Button onClick={() => void usersQuery.refetch()}>Retry</Button>}
        />
      ) : users.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No users found"
          description="No users match the current filters."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="px-4 py-3 font-medium">
                  User
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Role
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} className="border-b last:border-b-0">
                  <td className="px-4 py-3">
                    <p className="font-medium">{user.name}</p>
                    <p className="text-xs text-muted-foreground">{user.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`Role for ${user.name}`}
                      value={user.role}
                      onChange={(event) => {
                        const newRole = event.target.value as UserRole;
                        if (newRole !== user.role) {
                          setPendingAction({ type: 'role', user, newRole });
                        }
                      }}
                      className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                    >
                      {ROLE_OPTIONS.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        user.status === 'suspended' ? 'font-medium text-destructive' : ''
                      }
                    >
                      {user.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {user.status === 'active' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setPendingAction({ type: 'status', user, newStatus: 'suspended' })
                        }
                      >
                        Suspend
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setPendingAction({ type: 'status', user, newStatus: 'active' })
                        }
                      >
                        Reactivate
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {pagination !== undefined && pagination.totalPages > 1 ? (
            <div className="flex items-center justify-between px-4 py-3">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                Page {pagination.page} of {pagination.totalPages}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={!pagination.hasPreviousPage}
                  onClick={() => setPage((currentPage) => currentPage - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  disabled={!pagination.hasNextPage}
                  onClick={() => setPage((currentPage) => currentPage + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      <ConfirmDialog
        open={pendingAction !== null}
        title={
          pendingAction?.type === 'role'
            ? 'Change role'
            : pendingAction?.newStatus === 'suspended'
              ? 'Suspend user'
              : 'Reactivate user'
        }
        description={
          pendingAction === null
            ? ''
            : pendingAction.type === 'role'
              ? `"${pendingAction.user.name}" will change from ${pendingAction.user.role} to ${pendingAction.newRole}.`
              : pendingAction.newStatus === 'suspended'
                ? `"${pendingAction.user.name}" will not be able to log in until reactivated, and their sessions will be revoked.`
                : `"${pendingAction.user.name}" will be able to log in again.`
        }
        confirmLabel={
          pendingAction?.type === 'role'
            ? 'Change role'
            : pendingAction?.newStatus === 'suspended'
              ? 'Suspend user'
              : 'Reactivate user'
        }
        destructive={pendingAction?.type === 'status' && pendingAction.newStatus === 'suspended'}
        isPending={roleMutation.isPending || statusMutation.isPending}
        onConfirm={confirmPendingAction}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
