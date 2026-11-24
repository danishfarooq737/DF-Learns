import { useQuery } from '@tanstack/react-query';
import { Activity, BookOpen, GraduationCap, RefreshCw } from 'lucide-react';
import { useAuth } from '@/features/auth/auth-context';
import { fetchHealthStatus } from '@/services/health.service';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import type { ReactElement } from 'react';

function formatUptime(uptimeSeconds: number): string {
  if (uptimeSeconds < 60) {
    return `${uptimeSeconds}s`;
  }
  const minutes = Math.floor(uptimeSeconds / 60);
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

/** Live backend status card — real data from GET /api/v1/health, with loading and error states. */
function PlatformStatusCard(): ReactElement {
  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealthStatus,
  });

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>Platform status</CardTitle>
          {healthQuery.isSuccess ? (
            <Badge variant="success">Live</Badge>
          ) : (
            <Badge variant="outline">Checking</Badge>
          )}
        </div>
        <CardDescription>Live status of the DF Learn API</CardDescription>
      </CardHeader>
      <CardContent>
        {healthQuery.isPending ? (
          <div className="space-y-2" aria-label="Loading platform status">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : healthQuery.isError ? (
          <div className="space-y-3">
            <p className="text-sm text-destructive" role="alert">
              The API could not be reached. Make sure the backend is running on port 5000.
            </p>
            <Button variant="outline" size="sm" onClick={() => void healthQuery.refetch()}>
              <RefreshCw className="size-4" aria-hidden="true" />
              Retry
            </Button>
          </div>
        ) : (
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Status</dt>
              <dd className="font-medium">{healthQuery.data.status}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Environment</dt>
              <dd className="font-medium">{healthQuery.data.environment}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Version</dt>
              <dd className="font-medium">{healthQuery.data.version}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Uptime</dt>
              <dd className="font-medium">{formatUptime(healthQuery.data.uptimeSeconds)}</dd>
            </div>
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

export function DashboardPage(): ReactElement {
  const { user } = useAuth();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">
          Welcome back{user !== null ? `, ${user.name.split(' ')[0]}` : ''}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Your learning overview. Courses, enrollment and quizzes arrive with the next sprints.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <PlatformStatusCard />
        <Card>
          <CardHeader>
            <CardTitle>Your courses</CardTitle>
            <CardDescription>Courses you are enrolled in</CardDescription>
          </CardHeader>
          <CardContent>
            <EmptyState
              icon={BookOpen}
              title="No courses yet"
              description="Course creation and enrollment arrive in Sprint 3 and Sprint 4. When courses are published, they will appear here."
            />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Continue learning</CardTitle>
          <CardDescription>Pick up where you left off</CardDescription>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={GraduationCap}
            title="Nothing in progress"
            description="You have not enrolled in any courses yet. Once you enroll, your lessons and progress will show up here."
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent quiz results</CardTitle>
          <CardDescription>Your latest assessment performance</CardDescription>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={Activity}
            title="No quiz attempts yet"
            description="Quiz results and performance trends will appear here after you take your first quiz in Sprint 5."
          />
        </CardContent>
      </Card>
    </div>
  );
}
