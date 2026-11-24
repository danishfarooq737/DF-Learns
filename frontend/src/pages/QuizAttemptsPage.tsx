import type { ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3 } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { listQuizAttempts } from '@/services/quiz.service';
import { QUESTION_TYPE_LABELS } from '@/pages/QuizBuilderPage';

/**
 * Instructor attempts view: pass rate, average score, per-question
 * correct rates, and the full attempt roster for one quiz.
 */
export function QuizAttemptsPage(): ReactElement {
  const { courseId, quizId } = useParams<{ courseId: string; quizId: string }>();

  const analyticsQuery = useQuery({
    queryKey: ['quizzes', 'attempts', quizId],
    queryFn: () => listQuizAttempts(quizId as string),
    retry: false,
  });

  if (analyticsQuery.isPending) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const analytics = analyticsQuery.data;
  if (analytics === undefined) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Quiz not found"
        description="This quiz does not exist or you do not have access to its attempts."
      />
    );
  }

  const stats = [
    { label: 'Total attempts', value: String(analytics.totalAttempts) },
    { label: 'Submitted', value: String(analytics.submittedAttempts) },
    {
      label: 'Pass rate',
      value: analytics.passRate === null ? '—' : `${analytics.passRate}%`,
    },
    {
      label: 'Average score',
      value:
        analytics.averagePercentage === null ? '—' : `${analytics.averagePercentage}%`,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">
          Attempts — {analytics.quiz.title}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          <Link
            to={`/my-courses/${courseId}/quizzes`}
            className="text-primary underline-offset-4 hover:underline"
          >
            Back to quizzes
          </Link>
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <CardContent className="pt-6">
              <p className="text-sm text-muted-foreground">{stat.label}</p>
              <p className="font-display text-3xl font-bold">{stat.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Per-question correct rate</CardTitle>
        </CardHeader>
        <CardContent>
          {analytics.questions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No questions on this quiz yet.</p>
          ) : (
            <ul className="space-y-3">
              {analytics.questions.map((question) => (
                <li key={question.questionId} className="text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate">{question.questionText}</span>
                    <span className="shrink-0 font-medium">
                      {question.correctRate === null
                        ? 'No answers yet'
                        : `${question.correctRate}% correct (${question.correctCount}/${question.answeredCount})`}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {QUESTION_TYPE_LABELS[question.type]}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Attempts ({analytics.attempts.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {analytics.attempts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No student has attempted this quiz yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {analytics.attempts.map((attempt) => (
                <li
                  key={attempt.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
                >
                  <span>
                    {attempt.student?.name ?? 'Student'} ({attempt.student?.email ?? ''})
                  </span>
                  <span className="text-muted-foreground">
                    {attempt.status} ·{' '}
                    {attempt.status === 'in_progress'
                      ? 'in progress'
                      : `${attempt.percentage}% · ${attempt.passed ? 'Passed' : 'Not passed'}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
