import { useState, type ReactElement } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CourseStatusBadge } from '@/components/courses/CourseCard';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { ApiError } from '@/lib/api-client';
import { listAdminCourses, transitionCourse } from '@/services/course.service';
import type { Course, CourseStatus } from '@/types/api';

const STATUS_FILTERS: Array<{ value: '' | CourseStatus; label: string }> = [
  { value: '', label: 'All statuses' },
  { value: 'draft', label: 'Draft' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'approved', label: 'Approved' },
  { value: 'published', label: 'Published' },
  { value: 'archived', label: 'Archived' },
];

/**
 * Admin course review: every course including pending approvals, with
 * search + status filter and approve / reject (with a reason) actions.
 */
export function AdminCoursesPage(): ReactElement {
  const queryClient = useQueryClient();
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | CourseStatus>('');
  const [page, setPage] = useState(1);
  const [rejectingCourse, setRejectingCourse] = useState<Course | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const debouncedSearch = useDebouncedValue(searchText, 400);

  const adminCoursesQuery = useQuery({
    queryKey: ['courses', 'admin', debouncedSearch, statusFilter, page],
    queryFn: () =>
      listAdminCourses({
        q: debouncedSearch === '' ? undefined : debouncedSearch,
        status: statusFilter === '' ? undefined : statusFilter,
        page,
        limit: 12,
      }),
    retry: false,
  });

  const approveMutation = useMutation({
    mutationFn: (courseId: string) => transitionCourse(courseId, 'approve'),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['courses'] });
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not approve the course');
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (course: Course) => transitionCourse(course.id, 'reject', rejectionReason),
    onSuccess: async () => {
      setRejectingCourse(null);
      setRejectionReason('');
      await queryClient.invalidateQueries({ queryKey: ['courses'] });
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not reject the course');
    },
  });

  const courses = adminCoursesQuery.data?.courses ?? [];
  const pagination = adminCoursesQuery.data?.pagination;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Course review</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Review submitted courses: approve them for publishing or reject them with a reason the
          instructor can act on.
        </p>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <Input
          type="search"
          placeholder="Search courses…"
          aria-label="Search courses"
          value={searchText}
          onChange={(event) => {
            setPage(1);
            setSearchText(event.target.value);
          }}
          className="flex-1"
        />
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(event) => {
            setPage(1);
            setStatusFilter(event.target.value as '' | CourseStatus);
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

      {adminCoursesQuery.isPending ? (
        <div className="space-y-3" aria-label="Loading courses">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
      ) : adminCoursesQuery.isError ? (
        <EmptyState
          icon={ShieldCheck}
          title="Could not load courses"
          description="Something went wrong. Please try again."
          action={<Button onClick={() => void adminCoursesQuery.refetch()}>Retry</Button>}
        />
      ) : courses.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No courses found"
          description="No courses match the current filters."
        />
      ) : (
        <div className="space-y-3">
          {courses.map((course) => (
            <article key={course.id} className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/courses/${course.id}`}
                      className="font-display text-lg font-bold hover:underline"
                    >
                      {course.title}
                    </Link>
                    <CourseStatusBadge status={course.status} />
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    by {course.instructor.name} · {course.category.name} ·{' '}
                    {course.sectionCount} sections · {course.lessonCount} lessons
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {course.enrollmentCount} enrollments ·{' '}
                    {course.completionRate === null
                      ? 'no completions yet'
                      : `${course.completionRate}% completion`}{' '}
                    ·{' '}
                    {course.averageQuizScore === null
                      ? 'no quiz attempts yet'
                      : `${course.averageQuizScore}% avg quiz score (${course.quizAttempts} attempts)`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {course.status === 'submitted' ? (
                    <>
                      <Button
                        size="sm"
                        disabled={approveMutation.isPending}
                        onClick={() => approveMutation.mutate(course.id)}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setRejectingCourse(course);
                          setRejectionReason('');
                        }}
                      >
                        Reject
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            </article>
          ))}
          {pagination !== undefined && pagination.totalPages > 1 ? (
            <div className="flex items-center justify-between pt-2">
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
        open={rejectingCourse !== null}
        title="Reject course"
        description={
          rejectingCourse === null
            ? ''
            : `"${rejectingCourse.title}" will return to Draft with your reason attached, so the instructor knows what to fix.`
        }
        confirmLabel="Reject course"
        destructive
        isPending={rejectMutation.isPending}
        confirmDisabled={rejectionReason.trim() === ''}
        onConfirm={() => {
          if (rejectingCourse !== null) {
            rejectMutation.mutate(rejectingCourse);
          }
        }}
        onCancel={() => {
          setRejectingCourse(null);
          setRejectionReason('');
        }}
      >
        <div className="space-y-1.5">
          <label htmlFor="rejection-reason" className="text-sm font-medium leading-none">
            Rejection reason (required)
          </label>
          <textarea
            id="rejection-reason"
            rows={3}
            value={rejectionReason}
            onChange={(event) => setRejectionReason(event.target.value)}
            className="flex min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            placeholder="What should the instructor fix before resubmitting?"
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}
