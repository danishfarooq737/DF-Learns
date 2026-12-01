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
import { useLanguage } from '@/lib/i18n';

/** Lesson-type labels, resolved through t() at render time (not module load). */
function lessonTypeLabel(
  type: string,
  t: (key: 'lesson.video' | 'lesson.reading' | 'lesson.resource' | 'lesson.externalLink') => string,
): string {
  if (type === 'video') {
    return t('lesson.video');
  }
  if (type === 'text') {
    return t('lesson.reading');
  }
  if (type === 'resource') {
    return t('lesson.resource');
  }
  return t('lesson.externalLink');
}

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
  const { t } = useLanguage();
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
        <CardTitle>{t('courseDetail.quizzes')}</CardTitle>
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
                {quiz.questionCount === 1 ? t('courseDetail.question') : t('courseDetail.questions')}
                {quiz.timeLimitMinutes !== null ? ` · ${quiz.timeLimitMinutes} min` : ''}
                {quiz.attemptsRemaining !== null
                  ? ` · ${t('courseDetail.attemptsLeft', { count: quiz.attemptsRemaining })}`
                  : ''}
              </span>
              {quiz.attemptsRemaining === 0 ? (
                <span className="text-muted-foreground">{t('courseDetail.noAttemptsLeft')}</span>
              ) : (
                <Link
                  to={`/courses/${courseId}/quizzes/${quiz.id}/attempt`}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  {t('courseDetail.takeQuiz')}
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
  const { t } = useLanguage();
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
        title={t('courseDetail.courseNotFound')}
        description={t('lesson.courseNotFoundDesc')}
        action={
          <Link to="/courses" className={buttonVariants()}>
            {t('lesson.backToCourses')}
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
            {course.sectionCount}{' '}
            {course.sectionCount === 1 ? t('courseDetail.section') : t('courseDetail.sections')}
          </span>
          <span className="inline-flex items-center gap-1">
            <PlayCircle className="size-4" aria-hidden="true" />
            {course.lessonCount}{' '}
            {course.lessonCount === 1 ? t('courseDetail.lesson') : t('courseDetail.lessons')}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-4" aria-hidden="true" />
            {formatDuration(course.totalDurationSeconds)}
          </span>
          <span className="font-display text-base font-bold text-foreground">
            {course.isFree ? t('courses.free') : `$${course.price}`}
          </span>
        </div>
        {course.status === 'draft' && course.rejectionReason !== undefined ? (
          <p className="mt-3 rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm">
            {t('courseDetail.rejectionNote')}: {course.rejectionReason}
          </p>
        ) : null}
        {isOwnerOrAdmin ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to={`/my-courses/${course.id}/edit`} className={buttonVariants({ variant: 'outline' })}>
              {t('courseDetail.editCourse')}
            </Link>
            <Link
              to={`/my-courses/${course.id}/curriculum`}
              className={buttonVariants({ variant: 'outline' })}
            >
              {t('courseDetail.curriculumBuilder')}
            </Link>
            <Link
              to={`/my-courses/${course.id}/quizzes`}
              className={buttonVariants({ variant: 'outline' })}
            >
              {t('courseDetail.quizBuilder')}
            </Link>
          </div>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>{t('courseDetail.whatYouWillLearn')}</CardTitle>
            </CardHeader>
            <CardContent>
              {course.learningObjectives.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t('courseDetail.noObjectives')}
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
                  <h3 className="text-sm font-semibold">{t('courseDetail.prerequisites')}</h3>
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

          {isEnrolled || isOwnerOrAdmin ? (
            <Card>
              <CardHeader>
                <CardTitle>{t('courseDetail.forum')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  {t('courseDetail.forumDescription')}
                </p>
                <Link to={`/courses/${course.id}/forum`} className={buttonVariants()}>
                  {t('courseDetail.openForum')}
                </Link>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>{t('courseDetail.curriculum')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {curriculumQuery.isPending ? (
                <Skeleton className="h-32 w-full" />
              ) : sections.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t('courseDetail.noSections')}
                </p>
              ) : (
                sections.map((section) => (
                  <div key={section.id} className="rounded-lg border">
                    <div className="flex items-center justify-between gap-2 border-b bg-muted/50 px-4 py-3">
                      <h3 className="font-semibold">{section.title}</h3>
                      <span className="text-xs text-muted-foreground">
                        {section.lessonCount}{' '}
                        {section.lessonCount === 1 ? t('courseDetail.lesson') : t('courseDetail.lessons')} ·{' '}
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
                            {lessonTypeLabel(lesson.type, t)} ·{' '}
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
                <CardTitle>{t('courseDetail.enrollment')}</CardTitle>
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
                      aria-label={t('learning.percentComplete', {
                        percentage: progressQuery.data?.progressPercentage ?? 0,
                      })}
                    >
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${progressQuery.data?.progressPercentage ?? 0}%` }}
                      />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {t('lesson.lessonsCompletedCount', {
                        completed: progressQuery.data?.completedLessons ?? 0,
                        total: progressQuery.data?.totalLessons ?? course.lessonCount,
                      })}{' '}
                      · {progressQuery.data?.progressPercentage ?? 0}%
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
                      {t('learning.continueLearning')}
                    </Link>
                    {progressQuery.data?.progressPercentage === 100 ? (
                      <Link
                        to="/certificates"
                        className={buttonVariants({ variant: 'outline', className: 'w-full' })}
                      >
                        <Award className="mr-2 size-4" aria-hidden="true" />
                        {t('learning.viewCertificate')}
                      </Link>
                    ) : null}
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={() => setIsWithdrawDialogOpen(true)}
                    >
                      {t('courseDetail.withdrawFromCourse')}
                    </Button>
                  </>
                ) : course.isFree ? (
                  <>
                    <p className="text-sm text-muted-foreground">
                      {t('courseDetail.freeEnrollDesc')}
                    </p>
                    <Button
                      className="w-full"
                      onClick={() => enrollMutation.mutate()}
                      disabled={enrollMutation.isPending}
                    >
                      {enrollMutation.isPending ? t('lesson.enrolling') : t('lesson.enrollFree')}
                    </Button>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {t('lesson.paidNotAvailable')}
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
              <CardTitle>{t('courseDetail.aboutInstructor')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <p className="font-semibold">{course.instructor.name}</p>
              {course.instructor.bio !== undefined && course.instructor.bio !== '' ? (
                <p className="text-sm text-muted-foreground">{course.instructor.bio}</p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {t('courseDetail.noInstructorBio')}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {t('courseDetail.language')}: {course.language} ·{' '}
                {course.tags.length > 0
                  ? `${t('courseDetail.tags')}: ${course.tags.join(', ')}`
                  : t('courseDetail.noTags')}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
      <ConfirmDialog
        open={isWithdrawDialogOpen}
        title={t('courseDetail.withdrawTitle')}
        description={t('courseDetail.withdrawDesc')}
        confirmLabel={t('courseDetail.withdraw')}
        destructive
        isPending={withdrawMutation.isPending}
        onConfirm={() => withdrawMutation.mutate()}
        onCancel={() => setIsWithdrawDialogOpen(false)}
      />
    </div>
  );
}
