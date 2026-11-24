import type { ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, ShieldCheck } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { getAdminOverview, getAdminTrends } from '@/services/analytics.service';
import { listAuditLogs } from '@/services/admin.service';

/** Formats an ISO timestamp as a short local date + time. */
function formatDateTime(isoDate: string): string {
  return new Date(isoDate).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** Formats a YYYY-MM-DD trend date as a short label, e.g. "Nov 23". */
function formatTrendDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

interface StatCardProps {
  label: string;
  value: string;
  detail: string;
}

/** One stat card: big number, label, and a one-line breakdown. */
function StatCard({ label, value, detail }: StatCardProps): ReactElement {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-3xl font-bold tracking-tight">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}

/**
 * Admin dashboard: platform totals from real DB aggregations, a 30-day
 * activity chart, and the most recent audit-log entries. Empty states
 * show honest zeros — never invented sample numbers.
 */
export function AdminDashboardPage(): ReactElement {
  const overviewQuery = useQuery({
    queryKey: ['admin', 'analytics', 'overview'],
    queryFn: getAdminOverview,
    retry: false,
  });
  const trendsQuery = useQuery({
    queryKey: ['admin', 'analytics', 'trends', 30],
    queryFn: () => getAdminTrends(30),
    retry: false,
  });
  const activityQuery = useQuery({
    queryKey: ['admin', 'audit-logs', 'recent'],
    queryFn: () => listAuditLogs({ limit: 8 }),
    retry: false,
  });

  const overview = overviewQuery.data;
  const trends = trendsQuery.data;
  const recentActivity = activityQuery.data?.auditLogs ?? [];

  if (overviewQuery.isPending || trendsQuery.isPending) {
    return (
      <div className="space-y-6" aria-label="Loading admin dashboard">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (overviewQuery.isError || trendsQuery.isError || overview === undefined) {
    return (
      <EmptyState
        icon={ShieldCheck}
        title="Could not load the admin dashboard"
        description="Something went wrong. Please try again."
        action={
          <Button
            onClick={() => {
              void overviewQuery.refetch();
              void trendsQuery.refetch();
            }}
          >
            Retry
          </Button>
        }
      />
    );
  }

  const passRate =
    overview.quizAttempts.passRate === null
      ? 'No attempts yet'
      : `${overview.quizAttempts.passRate}% passed`;
  const averageScore =
    overview.quizAttempts.averagePercentage === null
      ? '—'
      : `${overview.quizAttempts.averagePercentage}% avg score`;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Admin dashboard</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Platform totals, computed live from the database — no sample data.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label="Total users"
          value={String(overview.users.total)}
          detail={`${overview.users.byRole.student} students · ${overview.users.byRole.instructor} instructors · ${overview.users.byRole.admin} admin`}
        />
        <StatCard
          label="Courses"
          value={String(overview.courses.total)}
          detail={`${overview.courses.byStatus.published} published · ${overview.courses.byStatus.draft} draft · ${overview.courses.byStatus.submitted} awaiting review`}
        />
        <StatCard
          label="Enrollments"
          value={String(overview.enrollments.total)}
          detail={`${overview.enrollments.active} active · ${overview.enrollments.completed} completed · ${overview.enrollments.withdrawn} withdrawn`}
        />
        <StatCard
          label="Certificates issued"
          value={String(overview.certificates.total)}
          detail="One per completed enrollment"
        />
        <StatCard
          label="Quiz attempts"
          value={String(overview.quizAttempts.total)}
          detail={`${passRate} · ${averageScore}`}
        />
        <StatCard
          label="AI requests"
          value={String(overview.aiUsage.totalRequests)}
          detail={
            overview.aiUsage.byFeature.length === 0
              ? 'No AI usage yet'
              : overview.aiUsage.byFeature
                  .map((feature) => `${feature.feature}: ${feature.requests}`)
                  .join(' · ')
          }
        />
      </div>

      <section className="rounded-xl border bg-card p-4 shadow-sm" aria-label="Activity trends">
        <div className="flex items-center gap-2">
          <BarChart3 className="size-5 text-muted-foreground" aria-hidden="true" />
          <h3 className="font-display text-lg font-bold">Last 30 days</h3>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          New users and new enrollments per day. Days with no activity show as zero.
        </p>
        <div className="mt-4 h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trends?.series ?? []} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis
                dataKey="date"
                tickFormatter={formatTrendDate}
                tick={{ fontSize: 12 }}
                interval="preserveStartEnd"
              />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip
                labelFormatter={(label) => formatTrendDate(String(label))}
                formatter={(value, name) => [value ?? 0, name]}
              />
              <Area
                type="monotone"
                dataKey="newUsers"
                name="New users"
                stroke="hsl(var(--primary))"
                fill="hsl(var(--primary))"
                fillOpacity={0.2}
              />
              <Area
                type="monotone"
                dataKey="newEnrollments"
                name="New enrollments"
                stroke="#059669"
                fill="#059669"
                fillOpacity={0.2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 shadow-sm" aria-label="Recent admin activity">
        <h3 className="font-display text-lg font-bold">Recent admin activity</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          The latest entries from the audit log — every admin action is recorded.
        </p>
        {activityQuery.isPending ? (
          <div className="mt-4 space-y-3" aria-label="Loading activity">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-10 w-full" />
            ))}
          </div>
        ) : recentActivity.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">No admin actions recorded yet.</p>
        ) : (
          <ul className="mt-4 divide-y">
            {recentActivity.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <p className="text-sm">
                  <span className="font-medium">{entry.actor.name}</span>{' '}
                  <span className="text-muted-foreground">{entry.action}</span>{' '}
                  <span className="text-muted-foreground">
                    ({entry.targetType} {entry.targetId.slice(0, 8)}…)
                  </span>
                </p>
                <time className="text-xs text-muted-foreground" dateTime={entry.createdAt}>
                  {formatDateTime(entry.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
