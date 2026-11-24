import type { ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3 } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { getInstructorCourseAnalytics } from '@/services/analytics.service';

/** Formats a rate: null (no data) shows as a dash, a number as a percent. */
function formatRate(rate: number | null): string {
  return rate === null ? '—' : `${rate}%`;
}

/** A horizontal completion bar: filled width = rate, with a text fallback. */
function CompletionBar({ rate, label }: { rate: number | null; label: string }): ReactElement {
  const widthPercent = rate === null ? 0 : rate;
  return (
    <div className="flex items-center gap-2">
      <div
        className="h-2 w-32 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={widthPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${widthPercent}%` }} />
      </div>
      <span className="text-xs text-muted-foreground">{formatRate(rate)}</span>
    </div>
  );
}

/**
 * One course's analytics in detail: per-lesson completion bars and
 * per-question correct rates for every quiz on the course.
 */
export function InstructorCourseAnalyticsPage(): ReactElement {
  const { courseId } = useParams<{ courseId: string }>();

  const analyticsQuery = useQuery({
    queryKey: ['instructor', 'analytics', 'courses', courseId],
    queryFn: () => getInstructorCourseAnalytics(courseId ?? ''),
    enabled: courseId !== undefined,
    retry: false,
  });

  const analytics = analyticsQuery.data;

  return (
    <div className="space-y-6">
      <div>
        <Link to="/instructor/analytics" className="text-sm text-primary hover:underline">
          ← Back to course analytics
        </Link>
        <h2 className="mt-2 font-display text-2xl font-bold tracking-tight">
          {analytics?.course.title ?? 'Course analytics'}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Lesson completion and quiz question performance for this course.
        </p>
      </div>

      {analyticsQuery.isPending ? (
        <div className="space-y-3" aria-label="Loading course analytics">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-20 w-full" />
          ))}
        </div>
      ) : analyticsQuery.isError || analytics === undefined ? (
        <EmptyState
          icon={BarChart3}
          title="Could not load course analytics"
          description="The course may not exist, or you may not own it."
          action={<Button onClick={() => void analyticsQuery.refetch()}>Retry</Button>}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <p className="text-sm font-medium text-muted-foreground">Enrollments</p>
              <p className="mt-1 font-display text-3xl font-bold">{analytics.enrollmentCount}</p>
            </div>
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <p className="text-sm font-medium text-muted-foreground">Completion rate</p>
              <p className="mt-1 font-display text-3xl font-bold">
                {formatRate(analytics.completionRate)}
              </p>
            </div>
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <p className="text-sm font-medium text-muted-foreground">Students taught</p>
              <p className="mt-1 font-display text-3xl font-bold">{analytics.studentsTaught}</p>
            </div>
          </div>

          <section className="rounded-xl border bg-card p-4 shadow-sm" aria-label="Lesson completion">
            <h3 className="font-display text-lg font-bold">Lesson completion</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              How many enrolled students completed each lesson.
            </p>
            {analytics.lessons.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">
                This course has no lessons yet.
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {analytics.lessons.map((lesson) => (
                  <li key={lesson.lessonId} className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">{lesson.lessonTitle}</p>
                      <p className="text-xs text-muted-foreground">
                        {lesson.sectionTitle} · {lesson.completedCount} of{' '}
                        {lesson.enrolledStudents} students
                      </p>
                    </div>
                    <CompletionBar
                      rate={lesson.completionRate}
                      label={`${lesson.lessonTitle} completion`}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border bg-card p-4 shadow-sm" aria-label="Quiz performance">
            <h3 className="font-display text-lg font-bold">Quiz performance</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Average scores and per-question correct rates.
            </p>
            {analytics.quizzes.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">
                This course has no quizzes yet.
              </p>
            ) : (
              <div className="mt-4 space-y-6">
                {analytics.quizzes.map((quizAnalytics) => (
                  <article key={quizAnalytics.quiz.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-medium">{quizAnalytics.quiz.title}</h4>
                      <p className="text-sm text-muted-foreground">
                        {quizAnalytics.submittedAttempts} attempts ·{' '}
                        {formatRate(quizAnalytics.passRate)} passed ·{' '}
                        {formatRate(quizAnalytics.averagePercentage)} avg
                      </p>
                    </div>
                    {quizAnalytics.questions.length === 0 ? (
                      <p className="mt-2 text-sm text-muted-foreground">
                        No questions answered yet.
                      </p>
                    ) : (
                      <ul className="mt-3 space-y-3">
                        {quizAnalytics.questions.map((question) => (
                          <li
                            key={question.questionId}
                            className="flex flex-wrap items-center justify-between gap-2"
                          >
                            <p className="max-w-xl text-sm">{question.questionText}</p>
                            <CompletionBar
                              rate={question.correctRate}
                              label={`Correct rate for: ${question.questionText}`}
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
