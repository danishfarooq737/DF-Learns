import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api-client';
import {
  abandonAttempt,
  getAttempt,
  listAvailableQuizzes,
  listMyAttemptsForQuiz,
  startAttempt,
  submitAttempt,
} from '@/services/quiz.service';
import type { AnswerValue, AttemptInProgress } from '@/types/api';

/** Renders the seconds left as a plain mm:ss countdown. */
function formatRemaining(totalSeconds: number): string {
  const safeSeconds = Math.max(0, totalSeconds);
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** One question in the all-at-once attempt form. */
function AttemptQuestionField({
  question,
  value,
  onChange,
}: {
  question: AttemptInProgress['questions'][number];
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue) => void;
}): ReactElement {
  if (question.type === 'short_answer') {
    return (
      <div className="space-y-1.5">
        <label
          htmlFor={`answer-${question.id}`}
          className="text-sm font-medium leading-none"
        >
          Your answer
        </label>
        <input
          id={`answer-${question.id}`}
          className="flex h-10 w-full rounded-md border bg-background px-3 text-sm"
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Type your answer"
        />
      </div>
    );
  }
  if (question.type === 'true_false') {
    return (
      <div className="space-y-2" role="radiogroup" aria-label={question.questionText}>
        {[true, false].map((option) => (
          <label
            key={String(option)}
            className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
          >
            <input
              type="radio"
              name={`answer-${question.id}`}
              checked={value === option}
              onChange={() => onChange(option)}
            />
            {option ? 'True' : 'False'}
          </label>
        ))}
      </div>
    );
  }
  if (question.type === 'multiple_select') {
    const selected = Array.isArray(value) ? value : [];
    return (
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">
          Tick every option that applies (exactly the right set earns the points).
        </p>
        {question.options.map((option, index) => (
          <label
            key={`option-${index}`}
            className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
          >
            <input
              type="checkbox"
              checked={selected.includes(index)}
              onChange={() =>
                onChange(
                  selected.includes(index)
                    ? selected.filter((selectedIndex) => selectedIndex !== index)
                    : [...selected, index],
                )
              }
            />
            {option.text}
          </label>
        ))}
      </div>
    );
  }
  return (
    <div className="space-y-2" role="radiogroup" aria-label={question.questionText}>
      {question.options.map((option, index) => (
        <label
          key={`option-${index}`}
          className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
        >
          <input
            type="radio"
            name={`answer-${question.id}`}
            checked={value === index}
            onChange={() => onChange(index)}
          />
          {option.text}
        </label>
      ))}
    </div>
  );
}

/**
 * Student attempt page: all questions at once, a countdown when the quiz
 * has a time limit, confirmation before submit, and auto-submit when the
 * timer runs out. Correct answers are never present in the data this page
 * receives — the attempt-start response strips them server-side.
 */
export function QuizAttemptPage(): ReactElement {
  const { courseId, quizId } = useParams<{ courseId: string; quizId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [liveAttempt, setLiveAttempt] = useState<AttemptInProgress | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [showSubmitDialog, setShowSubmitDialog] = useState(false);
  const [showAbandonDialog, setShowAbandonDialog] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const autoSubmittedRef = useRef(false);

  const availableQuery = useQuery({
    queryKey: ['courses', 'quizzes', 'available', courseId],
    queryFn: () => listAvailableQuizzes(courseId as string),
    retry: false,
  });

  const myAttemptsQuery = useQuery({
    queryKey: ['quizzes', 'attempts', 'my', quizId],
    queryFn: () => listMyAttemptsForQuiz(quizId as string),
    retry: false,
  });

  const quiz = availableQuery.data?.quizzes.find((availableQuiz) => availableQuiz.id === quizId);
  const existingInProgress = myAttemptsQuery.data?.attempts.find(
    (attempt) => attempt.status === 'in_progress',
  );

  const startMutation = useMutation({
    mutationFn: () => startAttempt(quizId as string),
    onSuccess: async (result) => {
      setLiveAttempt(result.attempt);
      await queryClient.invalidateQueries({ queryKey: ['quizzes', 'attempts', 'my', quizId] });
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not start the attempt');
    },
  });

  const submitMutation = useMutation({
    mutationFn: (payload: Array<{ questionId: string; selectedAnswer: AnswerValue }>) =>
      submitAttempt(liveAttempt?.id as string, { answers: payload }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['quizzes', 'attempts', 'my', quizId] });
      navigate(`/attempts/${result.attempt.id}`);
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not submit the attempt');
    },
  });

  const abandonMutation = useMutation({
    mutationFn: () => abandonAttempt(liveAttempt?.id as string),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['quizzes', 'attempts', 'my', quizId] });
      navigate(`/courses/${courseId}`);
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not abandon the attempt');
    },
  });

  /** Resume an in-progress attempt found in the list. */
  useEffect(() => {
    if (liveAttempt !== null || existingInProgress === undefined) {
      return;
    }
    let cancelled = false;
    void getAttempt(existingInProgress.id).then((result) => {
      if (cancelled) {
        return;
      }
      const attempt = result.attempt;
      if ('questions' in attempt) {
        setLiveAttempt(attempt);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [existingInProgress, liveAttempt]);

  /** Countdown: ticks every second from the server-provided deadline. */
  useEffect(() => {
    if (liveAttempt === null || liveAttempt.expiresAt === undefined) {
      setRemainingSeconds(null);
      return undefined;
    }
    const deadline = new Date(liveAttempt.expiresAt).getTime();
    const updateRemaining = (): void => {
      setRemainingSeconds(Math.floor((deadline - Date.now()) / 1000));
    };
    updateRemaining();
    const timerId = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timerId);
  }, [liveAttempt]);

  /** Auto-submit at zero — the server scores it and closes it as expired. */
  useEffect(() => {
    if (
      remainingSeconds !== null &&
      remainingSeconds <= 0 &&
      liveAttempt !== null &&
      !autoSubmittedRef.current
    ) {
      autoSubmittedRef.current = true;
      submitMutation.mutate(buildPayload());
    }
    // Intentionally runs only on the countdown reaching zero.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remainingSeconds]);

  function buildPayload(): Array<{ questionId: string; selectedAnswer: AnswerValue }> {
    if (liveAttempt === null) {
      return [];
    }
    const payload: Array<{ questionId: string; selectedAnswer: AnswerValue }> = [];
    for (const question of liveAttempt.questions) {
      const selectedAnswer = answers[question.id];
      if (selectedAnswer !== undefined) {
        payload.push({ questionId: question.id, selectedAnswer });
      }
    }
    return payload;
  }

  function onAnswer(questionId: string, value: AnswerValue): void {
    setAnswers((current) => ({ ...current, [questionId]: value }));
  }

  if (availableQuery.isPending || myAttemptsQuery.isPending) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (liveAttempt === null) {
    if (quiz === undefined) {
      return (
        <EmptyState
          icon={Clock}
          title="Quiz not available"
          description="This quiz is not published, or you are not enrolled in the course."
        />
      );
    }
    const attemptsLeft = quiz.attemptsRemaining === null ? 'Unlimited' : String(quiz.attemptsRemaining);
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>{quiz.title}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {quiz.description !== undefined ? (
              <p className="text-sm text-muted-foreground">{quiz.description}</p>
            ) : null}
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Questions</dt>
                <dd className="font-medium">{quiz.questionCount}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Time limit</dt>
                <dd className="font-medium">
                  {quiz.timeLimitMinutes === null ? 'Untimed' : `${quiz.timeLimitMinutes} minutes`}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Passing score</dt>
                <dd className="font-medium">{quiz.passingScorePercent}%</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Attempts used</dt>
                <dd className="font-medium">
                  {quiz.attemptsUsed} of {attemptsLeft}
                </dd>
              </div>
            </dl>
            {actionError !== null ? (
              <p role="alert" className="text-sm font-medium text-destructive">
                {actionError}
              </p>
            ) : null}
            <Button
              size="lg"
              className="w-full"
              disabled={startMutation.isPending || quiz.attemptsRemaining === 0}
              onClick={() => startMutation.mutate()}
            >
              {quiz.attemptsRemaining === 0 ? 'No attempts left' : 'Start attempt'}
            </Button>
            {existingInProgress !== undefined ? (
              <p className="text-center text-sm text-muted-foreground">
                You have an attempt in progress — resuming it now.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    );
  }

  const answeredCount = liveAttempt.questions.filter(
    (question) => answers[question.id] !== undefined,
  ).length;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">{liveAttempt.quizTitle}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {answeredCount} of {liveAttempt.questions.length} answered · Pass at{' '}
            {liveAttempt.passingScorePercent}%
          </p>
        </div>
        {remainingSeconds !== null ? (
          <p
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium ${
              remainingSeconds <= 60 ? 'border-destructive text-destructive' : ''
            }`}
            role="timer"
          >
            <Clock className="size-4" aria-hidden="true" /> {formatRemaining(remainingSeconds)}
          </p>
        ) : null}
      </div>

      {actionError !== null ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {actionError}
        </p>
      ) : null}

      <div className="space-y-4">
        {liveAttempt.questions.map((question, index) => (
          <Card key={question.id}>
            <CardHeader>
              <CardTitle className="text-base">
                Question {index + 1} · {question.points}{' '}
                {question.points === 1 ? 'point' : 'points'}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm">{question.questionText}</p>
              <AttemptQuestionField
                question={question}
                value={answers[question.id]}
                onChange={(value) => onAnswer(question.id, value)}
              />
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          size="lg"
          disabled={submitMutation.isPending}
          onClick={() => setShowSubmitDialog(true)}
        >
          Submit answers
        </Button>
        <Button variant="outline" size="lg" onClick={() => setShowAbandonDialog(true)}>
          Abandon attempt
        </Button>
      </div>

      <ConfirmDialog
        open={showSubmitDialog}
        title="Submit this attempt?"
        description={`${answeredCount} of ${liveAttempt.questions.length} questions answered. Unanswered questions count as wrong. You cannot change answers after submitting.`}
        confirmLabel="Submit attempt"
        isPending={submitMutation.isPending}
        onConfirm={() => {
          setShowSubmitDialog(false);
          submitMutation.mutate(buildPayload());
        }}
        onCancel={() => setShowSubmitDialog(false)}
      />
      <ConfirmDialog
        open={showAbandonDialog}
        title="Abandon this attempt?"
        description="Your answers so far will be discarded and the attempt closes as abandoned. Abandoned attempts do not count toward your attempt limit."
        confirmLabel="Abandon attempt"
        destructive
        isPending={abandonMutation.isPending}
        onConfirm={() => {
          setShowAbandonDialog(false);
          abandonMutation.mutate();
        }}
        onCancel={() => setShowAbandonDialog(false)}
      />
    </div>
  );
}
