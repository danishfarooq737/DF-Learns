import type { ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { getInstructorOverview } from '@/services/analytics.service';

/** Formats a rate: null (no data) shows as a dash, a number as a percent. */
function formatRate(rate: number | null): string {
  return rate === null ? '—' : `${rate}%`;
}

/**
 * Instructor analytics overview: one row per own course with enrollment
 * count, completion rate, average quiz score, and students taught.
 */
export function InstructorAnalyticsPage(): ReactElement {
  const overviewQuery = useQuery({
    queryKey: ['instructor', 'analytics', 'overview'],
    queryFn: getInstructorOverview,
    retry: false,
  });

  const overview = overviewQuery.data;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Course analytics</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          How your courses are doing — enrollments, completions, and quiz scores.
        </p>
      </div>

      {overviewQuery.isPending ? (
        <div className="space-y-3" aria-label="Loading analytics">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-20 w-full" />
          ))}
        </div>
      ) : overviewQuery.isError || overview === undefined ? (
        <EmptyState
          icon={BarChart3}
          title="Could not load analytics"
          description="Something went wrong. Please try again."
          action={<Button onClick={() => void overviewQuery.refetch()}>Retry</Button>}
        />
      ) : overview.courses.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No courses yet"
          description="Create a course and your analytics will show up here once students enroll."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <p className="text-sm font-medium text-muted-foreground">Courses</p>
              <p className="mt-1 font-display text-3xl font-bold">{overview.totalCourses}</p>
            </div>
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <p className="text-sm font-medium text-muted-foreground">Students taught</p>
              <p className="mt-1 font-display text-3xl font-bold">
                {overview.totalStudentsTaught}
              </p>
            </div>
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <p className="text-sm font-medium text-muted-foreground">Total enrollments</p>
              <p className="mt-1 font-display text-3xl font-bold">{overview.totalEnrollments}</p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="px-4 py-3 font-medium">
                    Course
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Enrollments
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Completion
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Avg quiz score
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Students
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    <span className="sr-only">Details</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {overview.courses.map((course) => (
                  <tr key={course.courseId} className="border-b last:border-b-0">
                    <td className="px-4 py-3 font-medium">{course.courseTitle}</td>
                    <td className="px-4 py-3">{course.enrollmentCount}</td>
                    <td className="px-4 py-3">{formatRate(course.completionRate)}</td>
                    <td className="px-4 py-3">{formatRate(course.averageQuizScore)}</td>
                    <td className="px-4 py-3">{course.studentsTaught}</td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/instructor/analytics/courses/${course.courseId}`}
                        className="font-medium text-primary hover:underline"
                      >
                        Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
