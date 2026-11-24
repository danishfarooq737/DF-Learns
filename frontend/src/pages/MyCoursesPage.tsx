import { useState, type ReactElement } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CourseStatusBadge } from '@/components/courses/CourseCard';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api-client';
import {
  deleteCourse,
  listMyCourses,
  transitionCourse,
} from '@/services/course.service';
import type { Course, CourseStatus } from '@/types/api';

const STATUS_FILTERS: Array<{ value: '' | CourseStatus; label: string }> = [
  { value: '', label: 'All statuses' },
  { value: 'draft', label: 'Draft' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'approved', label: 'Approved' },
  { value: 'published', label: 'Published' },
  { value: 'archived', label: 'Archived' },
];

interface PendingAction {
  kind: 'submit' | 'publish' | 'unpublish' | 'archive' | 'delete';
  course: Course;
}

const ACTION_COPY: Record<
  PendingAction['kind'],
  { title: string; description: (course: Course) => string; confirmLabel: string }
> = {
  submit: {
    title: 'Submit course for review',
    description: (course) =>
      `"${course.title}" will move to Submitted and an administrator will review it. You can still edit it while it is under review.`,
    confirmLabel: 'Submit for review',
  },
  publish: {
    title: 'Publish course',
    description: (course) =>
      `"${course.title}" will become publicly visible in the catalog. Students will be able to see it.`,
    confirmLabel: 'Publish',
  },
  unpublish: {
    title: 'Unpublish course',
    description: (course) =>
      `"${course.title}" will return to Draft and disappear from the public catalog.`,
    confirmLabel: 'Unpublish',
  },
  archive: {
    title: 'Archive course',
    description: (course) =>
      `"${course.title}" will be archived. Archiving is terminal — an archived course cannot be submitted again.`,
    confirmLabel: 'Archive',
  },
  delete: {
    title: 'Delete course',
    description: (course) =>
      `"${course.title}" and all of its sections and lessons will be permanently deleted. This cannot be undone.`,
    confirmLabel: 'Delete course',
  },
};

/**
 * Instructor course management: own courses with status badges and the
 * workflow actions (submit / publish / unpublish / archive / delete),
 * each behind an accessible confirmation dialog — never confirm().
 */
export function MyCoursesPage(): ReactElement {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<'' | CourseStatus>('');
  const [page, setPage] = useState(1);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const myCoursesQuery = useQuery({
    queryKey: ['courses', 'my', statusFilter, page],
    queryFn: () =>
      listMyCourses({
        status: statusFilter === '' ? undefined : statusFilter,
        page,
        limit: 12,
      }),
    retry: false,
  });

  const invalidateMyCourses = async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: ['courses', 'my'] });
    await queryClient.invalidateQueries({ queryKey: ['courses', 'catalog'] });
    await queryClient.invalidateQueries({ queryKey: ['courses', 'detail'] });
  };

  const transitionMutation = useMutation({
    mutationFn: (input: {
      courseId: string;
      action: 'submit' | 'publish' | 'unpublish' | 'archive';
    }) => transitionCourse(input.courseId, input.action),
    onSuccess: async () => {
      setPendingAction(null);
      await invalidateMyCourses();
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'The action failed');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (courseId: string) => deleteCourse(courseId),
    onSuccess: async () => {
      setPendingAction(null);
      await invalidateMyCourses();
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'The action failed');
    },
  });

  const onConfirmAction = (): void => {
    if (pendingAction === null) {
      return;
    }
    setActionError(null);
    if (pendingAction.kind === 'delete') {
      deleteMutation.mutate(pendingAction.course.id);
    } else {
      transitionMutation.mutate({
        courseId: pendingAction.course.id,
        action: pendingAction.kind,
      });
    }
  };

  const courses = myCoursesQuery.data?.courses ?? [];
  const pagination = myCoursesQuery.data?.pagination;
  const isPending = transitionMutation.isPending || deleteMutation.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">My Courses</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Create, edit and manage the courses you teach.
          </p>
        </div>
        <Link to="/my-courses/new" className={buttonVariants()}>
          <Plus className="size-4" aria-hidden="true" />
          New course
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="my-courses-status" className="text-sm font-medium">
          Status
        </label>
        <select
          id="my-courses-status"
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

      {myCoursesQuery.isPending ? (
        <div className="space-y-3" aria-label="Loading your courses">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
      ) : myCoursesQuery.isError ? (
        <EmptyState
          icon={BookOpen}
          title="Could not load your courses"
          description="Something went wrong. Please try again."
          action={<Button onClick={() => void myCoursesQuery.refetch()}>Retry</Button>}
        />
      ) : courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No courses yet"
          description="You have not created any courses yet. Start with your first one."
          action={
            <Link to="/my-courses/new" className={buttonVariants()}>
              Create your first course
            </Link>
          }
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
                  <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">
                    {course.description}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {course.category.name} · {course.sectionCount} sections · {course.lessonCount}{' '}
                    lessons
                    {course.rejectionReason !== undefined
                      ? ` · Rejection note: ${course.rejectionReason}`
                      : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={`/my-courses/${course.id}/edit`}
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    Edit
                  </Link>
                  <Link
                    to={`/my-courses/${course.id}/curriculum`}
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    Curriculum
                  </Link>
                  <Link
                    to={`/my-courses/${course.id}/quizzes`}
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    Quizzes
                  </Link>
                  {course.status === 'draft' ? (
                    <Button
                      size="sm"
                      onClick={() => setPendingAction({ kind: 'submit', course })}
                    >
                      Submit
                    </Button>
                  ) : null}
                  {course.status === 'approved' ? (
                    <Button
                      size="sm"
                      onClick={() => setPendingAction({ kind: 'publish', course })}
                    >
                      Publish
                    </Button>
                  ) : null}
                  {course.status === 'published' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPendingAction({ kind: 'unpublish', course })}
                    >
                      Unpublish
                    </Button>
                  ) : null}
                  {course.status !== 'archived' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPendingAction({ kind: 'archive', course })}
                    >
                      Archive
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => setPendingAction({ kind: 'delete', course })}
                  >
                    Delete
                  </Button>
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
        open={pendingAction !== null}
        title={pendingAction === null ? '' : ACTION_COPY[pendingAction.kind].title}
        description={
          pendingAction === null ? '' : ACTION_COPY[pendingAction.kind].description(pendingAction.course)
        }
        confirmLabel={pendingAction === null ? '' : ACTION_COPY[pendingAction.kind].confirmLabel}
        destructive={pendingAction?.kind === 'delete'}
        isPending={isPending}
        onConfirm={onConfirmAction}
        onCancel={() => {
          setPendingAction(null);
          setActionError(null);
        }}
      />
    </div>
  );
}
