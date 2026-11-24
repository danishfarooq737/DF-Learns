import type { ReactElement } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { getAttempt } from '@/services/quiz.service';
import type { AnswerValue, AttemptReview, AttemptReviewItem } from '@/types/api';

/** Renders an answer value as readable text. */
function answerText(item: AttemptReviewItem, value: AnswerValue | undefined): string {
  if (value === undefined) {
    return 'No answer';
  }
  if (typeof value === 'boolean') {
    return value ? 'True' : 'False';
  }
  if (typeof value === 'string') {
    return value === '' ? 'No answer' : value;
  }
  if (Array.isArray(value)) {
    return value.length === 0
      ? 'No answer'
      : value.map((index) => item.options[index]?.text ?? `#${index}`).join(', ');
  }
  return item.options[value]?.text ?? `#${value}`;
}

/** One question in the post-submission review. */
function ReviewQuestionItem({
  item,
  index,
}: {
  item: AttemptReviewItem;
  index: number;
}): ReactElement {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <CardTitle className="text-base">
            Question {index + 1} · {item.pointsEarned}/{item.points} points
          </CardTitle>
          <Badge variant={item.isCorrect ? 'default' : 'destructive'}>
            {item.isCorrect ? 'Correct' : 'Incorrect'}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p>{item.questionText}</p>
        <p>
          <span className="font-medium">Your answer: </span>
          {answerText(item, item.selectedAnswer)}
        </p>
        <p className="flex items-start gap-1.5">
          {item.isCorrect ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal-500" aria-hidden="true" />
          ) : (
            <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          )}
          <span>
            <span className="font-medium">Correct answer: </span>
            {answerText(item, item.correctAnswer)}
          </span>
        </p>
        {item.acceptedKeywords !== undefined && item.acceptedKeywords.length > 0 ? (
          <p className="text-muted-foreground">
            Accepted keywords: {item.acceptedKeywords.join(', ')}
          </p>
        ) : null}
        {item.explanation !== undefined ? (
          <p className="text-muted-foreground">Why: {item.explanation}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

/**
 * Results / review page: score, pass/fail, and per-question review with
 * correct answers and explanations — only ever shown after submission.
 */
export function QuizReviewPage(): ReactElement {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();

  const attemptQuery = useQuery({
    queryKey: ['attempts', attemptId],
    queryFn: () => getAttempt(attemptId as string),
    retry: false,
  });

  if (attemptQuery.isPending) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const attempt = attemptQuery.data?.attempt;
  if (attempt === undefined) {
    return (
      <EmptyState
        icon={CheckCircle2}
        title="Attempt not found"
        description="This attempt does not exist or you do not have access to it."
      />
    );
  }

  if ('questions' in attempt) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <EmptyState
          icon={CheckCircle2}
          title="Attempt in progress"
          description="This attempt has not been submitted yet — finish it to see your score."
        />
        <div className="flex justify-center">
          <Button
            onClick={() =>
              navigate(`/courses/${attempt.courseId}/quizzes/${attempt.quizId}/attempt`)
            }
          >
            Continue attempt
          </Button>
        </div>
      </div>
    );
  }

  if (!('review' in attempt)) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <EmptyState
          icon={XCircle}
          title="Attempt abandoned"
          description="This attempt was abandoned before submission, so there is no score or review."
        />
        <div className="flex justify-center">
          <Link to="/quizzes" className={buttonVariants({ variant: 'outline' })}>
            Back to my quizzes
          </Link>
        </div>
      </div>
    );
  }

  const review: AttemptReview = attempt;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">{review.quizTitle}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Submitted {new Date(review.submittedAt).toLocaleString()} ·{' '}
          {review.timeSpentSeconds} seconds spent
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-6 pt-6">
          <div>
            <p className="text-sm text-muted-foreground">Your score</p>
            <p className="font-display text-4xl font-bold">
              {review.score}/{review.totalPoints}
            </p>
            <p className="text-sm text-muted-foreground">{review.percentage}%</p>
          </div>
          <Badge variant={review.passed ? 'default' : 'destructive'} className="text-base">
            {review.passed ? 'Passed' : 'Not passed'}
          </Badge>
          <p className="text-sm text-muted-foreground">
            Passing score is {review.passingScorePercent}%.
            {review.status === 'expired'
              ? ' The time limit ran out, so the attempt closed as expired.'
              : ''}
          </p>
        </CardContent>
      </Card>

      <div className="space-y-4">
        {review.review.map((item, index) => (
          <ReviewQuestionItem key={item.questionId} item={item} index={index} />
        ))}
      </div>

      <div className="flex gap-2">
        <Link to={`/courses/${review.courseId}`} className={buttonVariants({ variant: 'outline' })}>
          Back to course
        </Link>
        <Link to="/quizzes" className={buttonVariants({ variant: 'outline' })}>
          My quizzes
        </Link>
      </div>
    </div>
  );
}
