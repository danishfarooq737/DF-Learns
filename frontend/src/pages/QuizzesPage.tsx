import type { ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { listMyAttempts } from '@/services/quiz.service';

/**
 * Student quizzes page: the student's own quiz attempts across all
 * courses, with score and pass/fail — a submitted attempt links to its
 * review, an in-progress one back to the attempt.
 */
export function QuizzesPage(): ReactElement {
  const attemptsQuery = useQuery({
    queryKey: ['attempts', 'my'],
    queryFn: () => listMyAttempts({ limit: 20 }),
    retry: false,
  });

  if (attemptsQuery.isPending) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const attempts = attemptsQuery.data?.attempts ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">My quizzes</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Your quiz attempts across all enrolled courses.
        </p>
      </div>

      {attempts.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No quiz attempts yet"
          description="Take a quiz from one of your enrolled courses — it will show up here with your score and review."
        />
      ) : (
        <div className="space-y-3">
          {attempts.map((attempt) => (
            <Card key={attempt.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6">
                <div className="min-w-0">
                  <p className="font-medium">{attempt.quizTitle}</p>
                  {attempt.courseTitle !== undefined ? (
                    <p className="text-sm text-muted-foreground">{attempt.courseTitle}</p>
                  ) : null}
                  <p className="text-sm text-muted-foreground">
                    Started {new Date(attempt.startedAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge
                    variant={
                      attempt.status === 'submitted' || attempt.status === 'expired'
                        ? attempt.passed
                          ? 'default'
                          : 'destructive'
                        : 'secondary'
                    }
                  >
                    {attempt.status === 'in_progress'
                      ? 'In progress'
                      : attempt.status === 'abandoned'
                        ? 'Abandoned'
                        : `${attempt.percentage}% · ${attempt.passed ? 'Passed' : 'Not passed'}`}
                  </Badge>
                  {attempt.status === 'in_progress' ? (
                    <Link
                      to={`/courses/${attempt.courseId}/quizzes/${attempt.quizId}/attempt`}
                      className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                    >
                      Continue
                    </Link>
                  ) : attempt.status === 'submitted' || attempt.status === 'expired' ? (
                    <Link
                      to={`/attempts/${attempt.id}`}
                      className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                    >
                      Review
                    </Link>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
