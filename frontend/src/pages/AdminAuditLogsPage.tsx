import { useState, type ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { listAuditLogs } from '@/services/admin.service';

const ACTION_FILTERS = [
  { value: '', label: 'All actions' },
  { value: 'course.approved', label: 'Course approved' },
  { value: 'course.rejected', label: 'Course rejected' },
  { value: 'user.role_changed', label: 'Role changed' },
  { value: 'user.suspended', label: 'User suspended' },
  { value: 'user.reactivated', label: 'User reactivated' },
];

/** Formats an ISO timestamp as a short local date + time. */
function formatDateTime(isoDate: string): string {
  return new Date(isoDate).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** Renders one audit-log details object as short "key: value" pairs. */
function DetailsText({ details }: { details: Record<string, unknown> }): ReactElement {
  const pairs = Object.entries(details).map(([key, value]) => `${key}: ${String(value)}`);
  if (pairs.length === 0) {
    return <span className="text-muted-foreground">—</span>;
  }
  return <span>{pairs.join(' · ')}</span>;
}

/**
 * Audit log viewer: the append-only trail of admin actions, newest
 * first, filterable by action and by target id.
 */
export function AdminAuditLogsPage(): ReactElement {
  const [actionFilter, setActionFilter] = useState('');
  const [targetSearch, setTargetSearch] = useState('');
  const [page, setPage] = useState(1);

  const debouncedTarget = useDebouncedValue(targetSearch, 400);

  const auditQuery = useQuery({
    queryKey: ['admin', 'audit-logs', actionFilter, debouncedTarget, page],
    queryFn: () =>
      listAuditLogs({
        action: actionFilter === '' ? undefined : actionFilter,
        targetId: debouncedTarget === '' ? undefined : debouncedTarget,
        page,
        limit: 20,
      }),
    retry: false,
  });

  const entries = auditQuery.data?.auditLogs ?? [];
  const pagination = auditQuery.data?.pagination;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Audit log</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Every admin action, recorded server-side. Entries are append-only — they cannot be
          edited or deleted.
        </p>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <select
          aria-label="Filter by action"
          value={actionFilter}
          onChange={(event) => {
            setPage(1);
            setActionFilter(event.target.value);
          }}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        >
          {ACTION_FILTERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <Input
          type="search"
          placeholder="Filter by target id…"
          aria-label="Filter by target id"
          value={targetSearch}
          onChange={(event) => {
            setPage(1);
            setTargetSearch(event.target.value);
          }}
          className="flex-1"
        />
      </div>

      {auditQuery.isPending ? (
        <div className="space-y-3" aria-label="Loading audit log">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-16 w-full" />
          ))}
        </div>
      ) : auditQuery.isError ? (
        <EmptyState
          icon={ScrollText}
          title="Could not load the audit log"
          description="Something went wrong. Please try again."
          action={<Button onClick={() => void auditQuery.refetch()}>Retry</Button>}
        />
      ) : entries.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No audit entries found"
          description="No admin actions match the current filters."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="px-4 py-3 font-medium">
                  When
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Actor
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Action
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Target
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Details
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-b align-top last:border-b-0">
                  <td className="whitespace-nowrap px-4 py-3">
                    <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt)}</time>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium">{entry.actor.name}</p>
                    <p className="text-xs text-muted-foreground">{entry.actor.email}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-medium">{entry.action}</td>
                  <td className="px-4 py-3">
                    <p className="text-muted-foreground">{entry.targetType}</p>
                    <p className="font-mono text-xs">{entry.targetId}</p>
                  </td>
                  <td className="px-4 py-3">
                    <DetailsText details={entry.details} />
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
    </div>
  );
}
