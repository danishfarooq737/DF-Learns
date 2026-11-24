import { Award, GraduationCap, PlayCircle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { listMyEnrollments } from '@/services/enrollment.service';
import type { Enrollment, EnrollmentStatus } from '@/types/api';
import type { ReactElement } from 'react';

const ENROLLMENT_STATUS_LABELS: Record<EnrollmentStatus, string> = {
  active: 'In progress',
  withdrawn: 'Withdrawn',
  completed: 'Completed',
};

const ENROLLMENT_STATUS_VARIANT: Record<
  EnrollmentStatus,
  'default' | 'secondary' | 'success' | 'outline'
> = {
  active: 'default',
  withdrawn: 'outline',
  completed: 'success',
};

/** Real progress bar — width comes from the stored percentage, never a guess. */
function ProgressBar({ percentage }: { percentage: number }): ReactElement {
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-muted"
      role="progressbar"
      aria-valuenow={percentage}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${percentage}% complete`}
    >
      <div className="h-full rounded-full bg-primary" style={{ width: `${percentage}%` }} />
    </div>
  );
}

function EnrollmentCard({ enrollment }: { enrollment: Enrollment }): ReactElement {
  const course = enrollment.course;
  const continueTarget =
    enrollment.nextLesson === null
      ? null
      : `/courses/${course.id}/learn/${enrollment.nextLesson.id}`;
  return (
    <Card className="flex flex-col">
      <CardHeader className="space-y-2 pb-2">
        <div className="flex items-start justify-between gap-2">
          <Badge variant={ENROLLMENT_STATUS_VARIANT[enrollment.status]}>
            {ENROLLMENT_STATUS_LABELS[enrollment.status]}
          </Badge>
          <span className="text-sm font-semibold">{enrollment.progressPercentage}%</span>
        </div>
        <CardTitle className="text-lg leading-snug">
          <Link to={`/courses/${course.id}`} className="hover:underline">
            {course.title}
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent className="mt-auto space-y-3 pt-2">
        <ProgressBar percentage={enrollment.progressPercentage} />
        <p className="text-sm text-muted-foreground">
          {enrollment.completedLessons} of {enrollment.totalLessons}{' '}
          {enrollment.totalLessons === 1 ? 'lesson' : 'lessons'} completed
          {enrollment.nextLesson !== null
            ? ` · Next: ${enrollment.nextLesson.title}`
            : ' · All lessons complete'}
        </p>
        {continueTarget !== null && enrollment.status !== 'withdrawn' ? (
          <Link
            to={continueTarget}
            className={buttonVariants({ size: 'sm' })}
          >
            <PlayCircle className="mr-2 size-4" aria-hidden="true" />
            Continue learning
          </Link>
        ) : enrollment.status === 'withdrawn' ? (
          <Link
            to={`/courses/${course.id}`}
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
          >
            View course
          </Link>
        ) : (
          <Link
            to={`/courses/${course.id}`}
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
          >
            Review course
          </Link>
        )}
        {enrollment.status === 'completed' ? (
          <Link to="/certificates" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
            <Award className="mr-2 size-4" aria-hidden="true" />
            View certificate
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}

/**
 * My Learning — the student's enrolled courses with real progress from
 * the backend. No fake courses: an empty enrollment list is an honest
 * empty state pointing at the catalog.
 */
export function MyLearningPage(): ReactElement {
  const enrollmentsQuery = useQuery({
    queryKey: ['enrollments', 'my'],
    queryFn: () => listMyEnrollments({ limit: 50 }),
    retry: false,
  });

  if (enrollmentsQuery.isPending) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">My Learning</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Your enrolled courses, lesson progress and learning activity.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading enrollments">
          {[0, 1, 2].map((skeletonIndex) => (
            <Skeleton key={skeletonIndex} className="h-44 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (enrollmentsQuery.isError || enrollmentsQuery.data === undefined) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">My Learning</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Your enrolled courses, lesson progress and learning activity.
          </p>
        </div>
        <EmptyState
          icon={GraduationCap}
          title="Could not load your enrollments"
          description="Something went wrong while loading your courses. Please try again."
          action={
            <button
              type="button"
              className={buttonVariants()}
              onClick={() => enrollmentsQuery.refetch()}
            >
              Try again
            </button>
          }
        />
      </div>
    );
  }

  const enrollments = enrollmentsQuery.data.enrollments;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">My Learning</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Your enrolled courses, lesson progress and learning activity.
        </p>
      </div>
      {enrollments.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="You are not enrolled in any courses yet"
          description="Browse the catalog and enroll in a free course to start learning."
          action={
            <Link to="/courses" className={buttonVariants()}>
              Browse courses
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {enrollments.map((enrollment) => (
            <EnrollmentCard key={enrollment.id} enrollment={enrollment} />
          ))}
        </div>
      )}
    </div>
  );
}
