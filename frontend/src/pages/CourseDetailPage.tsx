import type { ReactElement } from 'react';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, BookOpen, CheckCircle2, Clock, Layers, PlayCircle, SearchX } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { CourseStatusBadge, formatDuration } from '@/components/courses/CourseCard';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/auth-context';
import { getCourse, getCourseCurriculum } from '@/services/course.service';
import {
  enrollInCourse,
  getCourseEnrollment,
  getCourseProgress,
  withdrawFromCourse,
} from '@/services/enrollment.service';
import { listAvailableQuizzes } from '@/services/quiz.service';
import type { ApiError } from '@/lib/api-client';

const LESSON_TYPE_LABELS: Record<string, string> = {
  video: 'Video',
  text: 'Reading',
  resource: 'Resource',
  external: 'External link',
};

/**
 * Published quizzes an enrolled student may take. Hidden entirely for
 * visitors and non-enrolled students — the backend returns 403 there.
 */
function AvailableQuizzesCard({
  courseId,
  enabled,
}: {
  courseId: string;
  enabled: boolean;
}): ReactElement | null {
  const quizzesQuery = useQuery({
    queryKey: ['courses', 'quizzes', 'available', courseId],
    queryFn: () => listAvailableQuizzes(courseId),
    retry: false,
    enabled,
  });

  if (!enabled || quizzesQuery.isPending) {
    return null;
  }
  const quizzes = quizzesQuery.data?.quizzes ?? [];
  if (quizzes.length === 0) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Quizzes</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2">
          {quizzes.map((quiz) => (
            <li
              key={quiz.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
            >
              <span>
                {quiz.title} · {quiz.questionCount}{' '}
                {quiz.questionCount === 1 ? 'question' : 'questions'}
                {quiz.timeLimitMinutes !== null ? ` · ${quiz.timeLimitMinutes} min` : ''}
                {quiz.attemptsRemaining !== null
                  ? ` · ${quiz.attemptsRemaining} attempts left`
                  : ''}
              </span>
              {quiz.attemptsRemaining === 0 ? (
                <span className="text-muted-foreground">No attempts left</span>
              ) : (
                <Link
                  to={`/courses/${courseId}/quizzes/${quiz.id}/attempt`}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  Take quiz
                </Link>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/**
 * Course detail: objectives, prerequisites, instructor info and the
 * curriculum preview (sections + lessons with durations). The preview
 * never carries lesson content — the backend strips it for the public.
 * Owners and admins get a link to the curriculum builder.
 */
export function CourseDetailPage(): ReactElement {
  const { courseId } = useParams<{ courseId: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [isWithdrawDialogOpen, setIsWithdrawDialogOpen] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);

  const courseQuery = useQuery({
    queryKey: ['courses', 'detail', courseId],
    queryFn: () => getCourse(courseId as string),
    retry: false,
  });

  const curriculumQuery = useQuery({
    queryKey: ['courses', 'curriculum', courseId],
    queryFn: () => getCourseCurriculum(courseId as string),
    retry: false,
    enabled: courseQuery.isSuccess,
  });

  const maybeCourse = courseQuery.data?.course;
  const isOwnerOrAdmin =
    user !== null &&
    maybeCourse !== undefined &&
    (user.role === 'admin' || maybeCourse.instructor.id === user.id);
  const canEnroll =
    user !== null &&
    user.role === 'student' &&
    maybeCourse !== undefined &&
    maybeCourse.status === 'published';

  const enrollmentQuery = useQuery({
    queryKey: ['courses', 'enrollment', courseId],
    queryFn: () => getCourseEnrollment(courseId as string),
    retry: false,
    enabled: canEnroll,
  });

  const isEnrolled = enrollmentQuery.data?.enrolled === true;

  const progressQuery = useQuery({
    queryKey: ['courses', 'progress', courseId],
    queryFn: () => getCourseProgress(courseId as string),
    retry: false,
    enabled: isEnrolled,
  });

  const enrollMutation = useMutation({
    mutationFn: () => enrollInCourse(courseId as string),
    onSuccess: () => {
      setEnrollError(null);
      void queryClient.invalidateQueries({ queryKey: ['courses', 'enrollment', courseId] });
      void queryClient.invalidateQueries({ queryKey: ['enrollments', 'my'] });
    },
    onError: (error: ApiError) => {
      setEnrollError(error.message);
    },
  });

  const withdrawMutation = useMutation({
    mutationFn: () => withdrawFromCourse(courseId as string),
    onSuccess: () => {
      setIsWithdrawDialogOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['courses', 'enrollment', courseId] });
      void queryClient.invalidateQueries({ queryKey: ['courses', 'progress', courseId] });
      void queryClient.invalidateQueries({ queryKey: ['enrollments', 'my'] });
    },
  });

  if (courseQuery.isPending) {
    return (
      <div className="space-y-4" aria-label="Loading course">
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (courseQuery.isError || courseQuery.data === undefined) {
    return (
      <EmptyState
        icon={SearchX}
        title="Course not found"
        description="This course does not exist or is not published yet."
        action={
          <Link to="/courses" className={buttonVariants()}>
            Back to courses
          </Link>
        }
      />
    );
  }

  const course = courseQuery.data.course;
  const sections = curriculumQuery.data?.sections ?? [];
  const nextLessonId =
    progressQuery.data?.lessons.find((lesson) => lesson.status !== 'completed')?.lessonId ??
    progressQuery.data?.lessons[0]?.lessonId;

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{course.category.name}</Badge>
          <CourseStatusBadge status={course.status} />
          <Badge variant="outline">{course.difficulty}</Badge>
        </div>
        <h2 className="mt-3 font-display text-3xl font-bold tracking-tight">{course.title}</h2>
        <p className="mt-2 max-w-3xl text-muted-foreground">{course.description}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Layers className="size-4" aria-hidden="true" />
            {course.sectionCount} {course.sectionCount === 1 ? 'section' : 'sections'}
          </span>
          <span className="inline-flex items-center gap-1">
            <PlayCircle className="size-4" aria-hidden="true" />
            {course.lessonCount} {course.lessonCount === 1 ? 'lesson' : 'lessons'}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-4" aria-hidden="true" />
            {formatDuration(course.totalDurationSeconds)}
          </span>
          <span className="font-display text-base font-bold text-foreground">
            {course.isFree ? 'Free' : `$${course.price}`}
          </span>
        </div>
        {course.status === 'draft' && course.rejectionReason !== undefined ? (
          <p className="mt-3 rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm">
            Rejection note: {course.rejectionReason}
          </p>
        ) : null}
        {isOwnerOrAdmin ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to={`/my-courses/${course.id}/edit`} className={buttonVariants({ variant: 'outline' })}>
              Edit course
            </Link>
            <Link
              to={`/my-courses/${course.id}/curriculum`}
              className={buttonVariants({ variant: 'outline' })}
            >
              Curriculum builder
            </Link>
            <Link
              to={`/my-courses/${course.id}/quizzes`}
              className={buttonVariants({ variant: 'outline' })}
            >
              Quiz builder
            </Link>
          </div>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>What you will learn</CardTitle>
            </CardHeader>
            <CardContent>
              {course.learningObjectives.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  The instructor has not listed learning objectives yet.
                </p>
              ) : (
                <ul className="space-y-2">
                  {course.learningObjectives.map((objective) => (
                    <li key={objective} className="flex items-start gap-2 text-sm">
                      <CheckCircle2
                        className="mt-0.5 size-4 shrink-0 text-teal-500"
                        aria-hidden="true"
                      />
                      {objective}
                    </li>
                  ))}
                </ul>
              )}
              {course.prerequisites.length > 0 ? (
                <div className="mt-6">
                  <h3 className="text-sm font-semibold">Prerequisites</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                    {course.prerequisites.map((prerequisite) => (
                      <li key={prerequisite}>{prerequisite}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <AvailableQuizzesCard courseId={course.id} enabled={isEnrolled} />

          <Card>
            <CardHeader>
              <CardTitle>Curriculum</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {curriculumQuery.isPending ? (
                <Skeleton className="h-32 w-full" />
              ) : sections.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  This course has no sections yet.
                </p>
              ) : (
                sections.map((section) => (
                  <div key={section.id} className="rounded-lg border">
                    <div className="flex items-center justify-between gap-2 border-b bg-muted/50 px-4 py-3">
                      <h3 className="font-semibold">{section.title}</h3>
                      <span className="text-xs text-muted-foreground">
                        {section.lessonCount} {section.lessonCount === 1 ? 'lesson' : 'lessons'} ·{' '}
                        {formatDuration(section.totalDurationSeconds)}
                      </span>
                    </div>
                    <ul>
                      {section.lessons.map((lesson) => (
                        <li
                          key={lesson.id}
                          className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm"
                        >
                          <span className="flex items-center gap-2">
                            <BookOpen className="size-4 text-muted-foreground" aria-hidden="true" />
                            {lesson.title}
                          </span>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {LESSON_TYPE_LABELS[lesson.type] ?? lesson.type} ·{' '}
                            {formatDuration(lesson.durationSeconds)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          {canEnroll ? (
            <Card>
              <CardHeader>
                <CardTitle>Enrollment</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {enrollmentQuery.isPending ? (
                  <Skeleton className="h-10 w-full" />
                ) : isEnrolled ? (
                  <>
                    <div
                      className="h-2 w-full overflow-hidden rounded-full bg-muted"
                      role="progressbar"
                      aria-valuenow={progressQuery.data?.progressPercentage ?? 0}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${progressQuery.data?.progressPercentage ?? 0}% complete`}
                    >
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${progressQuery.data?.progressPercentage ?? 0}%` }}
                      />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {progressQuery.data?.completedLessons ?? 0} of{' '}
                      {progressQuery.data?.totalLessons ?? course.lessonCount} lessons completed ·{' '}
                      {progressQuery.data?.progressPercentage ?? 0}%
                    </p>
                    <Link
                      to={
                        nextLessonId !== undefined
                          ? `/courses/${course.id}/learn/${nextLessonId}`
                          : `/courses/${course.id}/learn`
                      }
                      className={buttonVariants({ className: 'w-full' })}
                    >
                      <PlayCircle className="mr-2 size-4" aria-hidden="true" />
                      Continue learning
                    </Link>
                    {progressQuery.data?.progressPercentage === 100 ? (
                      <Link
                        to="/certificates"
                        className={buttonVariants({ variant: 'outline', className: 'w-full' })}
                      >
                        <Award className="mr-2 size-4" aria-hidden="true" />
                        View certificate
                      </Link>
                    ) : null}
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={() => setIsWithdrawDialogOpen(true)}
                    >
                      Withdraw from course
                    </Button>
                  </>
                ) : course.isFree ? (
                  <>
                    <p className="text-sm text-muted-foreground">
                      This course is free — enroll to access all lessons and track your progress.
                    </p>
                    <Button
                      className="w-full"
                      onClick={() => enrollMutation.mutate()}
                      disabled={enrollMutation.isPending}
                    >
                      {enrollMutation.isPending ? 'Enrolling…' : 'Enroll now — free'}
                    </Button>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Paid enrollment is not available yet — payments arrive in a later sprint, so
                    this course cannot be enrolled in for now.
                  </p>
                )}
                {enrollError !== null ? (
                  <p className="text-sm text-destructive" role="alert">
                    {enrollError}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>About the instructor</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <p className="font-semibold">{course.instructor.name}</p>
              {course.instructor.bio !== undefined && course.instructor.bio !== '' ? (
                <p className="text-sm text-muted-foreground">{course.instructor.bio}</p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No instructor bio yet.
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Language: {course.language} · {course.tags.length > 0 ? `Tags: ${course.tags.join(', ')}` : 'No tags'}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
      <ConfirmDialog
        open={isWithdrawDialogOpen}
        title="Withdraw from this course?"
        description="You will lose access to the lesson content until you enroll again. Your progress is kept if you re-enroll."
        confirmLabel="Withdraw"
        destructive
        isPending={withdrawMutation.isPending}
        onConfirm={() => withdrawMutation.mutate()}
        onCancel={() => setIsWithdrawDialogOpen(false)}
      />
    </div>
  );
}
