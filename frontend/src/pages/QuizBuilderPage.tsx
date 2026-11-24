import { useState, type ReactElement } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField } from '@/components/ui/form-field';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api-client';
import { questionFormSchema, quizFormSchema, type QuizFormValues } from '@/schemas/quiz';
import { getCourse, getCourseCurriculum } from '@/services/course.service';
import { generateQuizWithAi } from '@/services/ai.service';
import type { AiDifficulty } from '@/types/api';
import {
  createQuestion,
  createQuiz,
  deleteQuestion,
  deleteQuiz,
  listCourseQuizzes,
  listQuizQuestions,
  reorderQuestions,
  transitionQuiz,
  updateQuestion,
  type CreateQuestionInput,
} from '@/services/quiz.service';
import type { Quiz, QuizQuestion, QuestionType } from '@/types/api';

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: 'Multiple choice',
  multiple_select: 'Multiple select',
  true_false: 'True / False',
  short_answer: 'Short answer',
};

/** Correct-answer summary shown in the instructor's question list. */
function correctAnswerSummary(question: QuizQuestion): string {
  if (question.type === 'multiple_choice') {
    const correctOption = question.options[question.correctOptionIndex ?? -1];
    return correctOption === undefined ? 'No correct option' : `Correct: ${correctOption.text}`;
  }
  if (question.type === 'multiple_select') {
    const correctTexts = (question.correctOptionIndexes ?? []).map(
      (index) => question.options[index]?.text ?? '?',
    );
    return `Correct: ${correctTexts.join(', ')}`;
  }
  if (question.type === 'true_false') {
    return `Correct: ${question.correctBoolean === true ? 'True' : 'False'}`;
  }
  if (question.correctAnswerText !== undefined) {
    return `Accepted answer: ${question.correctAnswerText}`;
  }
  return `Keywords: ${(question.acceptedKeywords ?? []).join(', ')}`;
}

interface QuestionFormState {
  questionText: string;
  type: QuestionType;
  options: string[];
  correctOptionIndex: number;
  correctOptionIndexes: number[];
  correctBoolean: boolean;
  correctAnswerText: string;
  acceptedKeywords: string;
  points: number;
  explanation: string;
}

function defaultQuestionState(type: QuestionType): QuestionFormState {
  return {
    questionText: '',
    type,
    options: ['', ''],
    correctOptionIndex: 0,
    correctOptionIndexes: [],
    correctBoolean: true,
    correctAnswerText: '',
    acceptedKeywords: '',
    points: 1,
    explanation: '',
  };
}

function questionStateFrom(question: QuizQuestion): QuestionFormState {
  return {
    questionText: question.questionText,
    type: question.type,
    options:
      question.options.length > 0
        ? question.options.map((option) => option.text)
        : ['', ''],
    correctOptionIndex: question.correctOptionIndex ?? 0,
    correctOptionIndexes: question.correctOptionIndexes ?? [],
    correctBoolean: question.correctBoolean ?? true,
    correctAnswerText: question.correctAnswerText ?? '',
    acceptedKeywords: (question.acceptedKeywords ?? []).join(', '),
    points: question.points,
    explanation: question.explanation ?? '',
  };
}

/**
 * Inline question form for creating and editing. Option editing is kept
 * in local state (a dynamic list does not fit the flat form schema), and
 * the merged payload is validated against the shared question schema on
 * submit — the backend validates again regardless.
 */
function QuestionForm({
  quizId,
  questionId,
  initialValues,
  onDone,
}: {
  quizId: string;
  questionId?: string;
  initialValues?: QuizQuestion;
  onDone: () => void;
}): ReactElement {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const [state, setState] = useState<QuestionFormState>(() =>
    initialValues === undefined
      ? defaultQuestionState('multiple_choice')
      : questionStateFrom(initialValues),
  );

  const saveMutation = useMutation({
    mutationFn: async (input: CreateQuestionInput) => {
      if (questionId === undefined) {
        return createQuestion(quizId, input);
      }
      return updateQuestion(questionId, input);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['quizzes', 'questions', quizId] });
      await queryClient.invalidateQueries({ queryKey: ['courses', 'quizzes'] });
      onDone();
    },
    onError: (error: unknown) => {
      setFormError(error instanceof ApiError ? error.message : 'Could not save the question');
    },
  });

  function updateState(patch: Partial<QuestionFormState>): void {
    setState((current) => ({ ...current, ...patch }));
  }

  function updateOption(index: number, text: string): void {
    updateState({
      options: state.options.map((option, optionIndex) =>
        optionIndex === index ? text : option,
      ),
    });
  }

  function removeOption(index: number): void {
    const nextOptions = state.options.filter((_option, optionIndex) => optionIndex !== index);
    const nextCorrectIndexes = state.correctOptionIndexes.filter(
      (correctIndex) => correctIndex !== index,
    );
    updateState({
      options: nextOptions,
      correctOptionIndex: Math.min(state.correctOptionIndex, nextOptions.length - 1),
      correctOptionIndexes: nextCorrectIndexes,
    });
  }

  function toggleCorrectOption(index: number): void {
    const nextCorrectIndexes = state.correctOptionIndexes.includes(index)
      ? state.correctOptionIndexes.filter((correctIndex) => correctIndex !== index)
      : [...state.correctOptionIndexes, index];
    updateState({ correctOptionIndexes: nextCorrectIndexes });
  }

  function buildPayload(): CreateQuestionInput {
    const base = {
      questionText: state.questionText.trim(),
      points: state.points,
      explanation: state.explanation.trim() === '' ? undefined : state.explanation.trim(),
    };
    if (state.type === 'multiple_choice') {
      return {
        ...base,
        type: 'multiple_choice',
        options: state.options.map((text) => ({ text: text.trim() })),
        correctOptionIndex: state.correctOptionIndex,
      };
    }
    if (state.type === 'multiple_select') {
      return {
        ...base,
        type: 'multiple_select',
        options: state.options.map((text) => ({ text: text.trim() })),
        correctOptionIndexes: state.correctOptionIndexes,
      };
    }
    if (state.type === 'true_false') {
      return { ...base, type: 'true_false', correctBoolean: state.correctBoolean };
    }
    return {
      ...base,
      type: 'short_answer',
      correctAnswerText:
        state.correctAnswerText.trim() === '' ? undefined : state.correctAnswerText.trim(),
      acceptedKeywords:
        state.acceptedKeywords.trim() === ''
          ? undefined
          : state.acceptedKeywords
              .split(',')
              .map((keyword) => keyword.trim())
              .filter((keyword) => keyword !== ''),
    };
  }

  function onSubmit(event: React.FormEvent): void {
    event.preventDefault();
    const payload = buildPayload();
    const validation = questionFormSchema.safeParse(payload);
    if (!validation.success) {
      setFormError(validation.error.issues[0]?.message ?? 'Check the question fields');
      return;
    }
    setFormError(null);
    saveMutation.mutate(payload);
  }

  const isChoice = state.type === 'multiple_choice' || state.type === 'multiple_select';

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg border bg-muted/30 p-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor={`question-type-${questionId ?? 'new'}`} className="text-sm font-medium">
            Question type
          </label>
          <select
            id={`question-type-${questionId ?? 'new'}`}
            className="flex h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={state.type}
            onChange={(event) => {
              const nextType = event.target.value as QuestionType;
              setState((current) => ({ ...defaultQuestionState(nextType), questionText: current.questionText }));
            }}
          >
            {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((type) => (
              <option key={type} value={type}>
                {QUESTION_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </div>
        <FormField
          label="Points"
          type="number"
          min={1}
          max={100}
          value={state.points}
          onChange={(event) => updateState({ points: Number(event.target.value) || 1 })}
        />
      </div>
      <FormField
        label="Question"
        value={state.questionText}
        onChange={(event) => updateState({ questionText: event.target.value })}
      />
      {isChoice ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">Options</p>
          {state.options.map((option, index) => (
            <div key={`option-${index}`} className="flex items-center gap-2">
              {state.type === 'multiple_choice' ? (
                <input
                  type="radio"
                  name={`correct-${questionId ?? 'new'}`}
                  aria-label={`Mark option ${index + 1} as correct`}
                  checked={state.correctOptionIndex === index}
                  onChange={() => updateState({ correctOptionIndex: index })}
                />
              ) : (
                <input
                  type="checkbox"
                  aria-label={`Mark option ${index + 1} as correct`}
                  checked={state.correctOptionIndexes.includes(index)}
                  onChange={() => toggleCorrectOption(index)}
                />
              )}
              <input
                className="h-10 flex-1 rounded-md border bg-background px-3 text-sm"
                value={option}
                placeholder={`Option ${index + 1}`}
                onChange={(event) => updateOption(index, event.target.value)}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={state.options.length <= 2}
                onClick={() => removeOption(index)}
                aria-label={`Remove option ${index + 1}`}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={state.options.length >= 8}
            onClick={() => updateState({ options: [...state.options, ''] })}
          >
            <Plus className="size-4" aria-hidden="true" /> Add option
          </Button>
          <p className="text-xs text-muted-foreground">
            {state.type === 'multiple_choice'
              ? 'Pick the one correct option.'
              : 'Tick every correct option — students must pick exactly that set (no partial credit).'}
          </p>
        </div>
      ) : null}
      {state.type === 'true_false' ? (
        <div className="flex items-center gap-4">
          <span className="text-sm font-medium">Correct answer</span>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="radio"
              name={`tf-${questionId ?? 'new'}`}
              checked={state.correctBoolean === true}
              onChange={() => updateState({ correctBoolean: true })}
            />
            True
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="radio"
              name={`tf-${questionId ?? 'new'}`}
              checked={state.correctBoolean === false}
              onChange={() => updateState({ correctBoolean: false })}
            />
            False
          </label>
        </div>
      ) : null}
      {state.type === 'short_answer' ? (
        <div className="space-y-3">
          <FormField
            label="Accepted answer (exact match, case-insensitive)"
            value={state.correctAnswerText}
            onChange={(event) => updateState({ correctAnswerText: event.target.value })}
            hint="Leave empty to score by keywords only."
          />
          <FormField
            label="Accepted keywords (comma-separated)"
            value={state.acceptedKeywords}
            onChange={(event) => updateState({ acceptedKeywords: event.target.value })}
            hint="When set, the answer passes when it contains every keyword."
          />
        </div>
      ) : null}
      <FormField
        label="Explanation (shown after submission)"
        value={state.explanation}
        onChange={(event) => updateState({ explanation: event.target.value })}
      />
      {formError !== null ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {formError}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={saveMutation.isPending}>
          {questionId === undefined ? 'Add question' : 'Save question'}
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function questionDragId(questionId: string): string {
  return `question:${questionId}`;
}

function questionIdFromDragId(dragId: string): string {
  return dragId.replace('question:', '');
}

function SortableQuestionRow({
  question,
  onEdit,
  onDelete,
}: {
  question: QuizQuestion;
  onEdit: () => void;
  onDelete: () => void;
}): ReactElement {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: questionDragId(question.id),
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-start gap-2 rounded-lg border bg-background p-3 ${
        isDragging ? 'opacity-60' : ''
      }`}
    >
      <button
        type="button"
        className="mt-1 cursor-grab text-muted-foreground"
        aria-label={`Drag to reorder ${question.questionText}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{question.questionText}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {QUESTION_TYPE_LABELS[question.type]} · {question.points}{' '}
          {question.points === 1 ? 'point' : 'points'} · {correctAnswerSummary(question)}
        </p>
        {question.explanation !== undefined ? (
          <p className="mt-0.5 text-xs text-muted-foreground">Why: {question.explanation}</p>
        ) : null}
      </div>
      <Button type="button" variant="ghost" size="sm" onClick={onEdit} aria-label="Edit question">
        <Pencil className="size-4" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onDelete}
        aria-label="Delete question"
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </Button>
    </li>
  );
}

/** Question management for one quiz: list, add/edit, reorder, delete. */
function QuestionManager({ quiz }: { quiz: Quiz }): ReactElement {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<QuizQuestion | null>(null);
  const [deletingQuestion, setDeletingQuestion] = useState<QuizQuestion | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const questionsQuery = useQuery({
    queryKey: ['quizzes', 'questions', quiz.id],
    queryFn: () => listQuizQuestions(quiz.id),
    retry: false,
  });

  const questions = questionsQuery.data?.questions ?? [];

  const deleteQuestionMutation = useMutation({
    mutationFn: (questionId: string) => deleteQuestion(questionId),
    onSuccess: async () => {
      setDeletingQuestion(null);
      await queryClient.invalidateQueries({ queryKey: ['quizzes', 'questions', quiz.id] });
      await queryClient.invalidateQueries({ queryKey: ['courses', 'quizzes'] });
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not delete the question');
    },
  });

  const reorderMutation = useMutation({
    mutationFn: (questionIds: string[]) => reorderQuestions(quiz.id, questionIds),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['quizzes', 'questions', quiz.id] });
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not save the new order');
    },
  });

  const onDragEnd = (event: DragEndEvent): void => {
    const { active, over } = event;
    if (over === null || active.id === over.id) {
      return;
    }
    const oldIndex = questions.findIndex(
      (question) => question.id === questionIdFromDragId(String(active.id)),
    );
    const newIndex = questions.findIndex(
      (question) => question.id === questionIdFromDragId(String(over.id)),
    );
    if (oldIndex === -1 || newIndex === -1) {
      return;
    }
    const reordered = arrayMove(questions, oldIndex, newIndex);
    reorderMutation.mutate(reordered.map((question) => question.id));
  };

  return (
    <div className="space-y-3 border-t pt-4">
      <div className="flex items-center justify-between">
        <h4 className="font-medium">Questions ({questions.length})</h4>
        {!showForm && editingQuestion === null ? (
          <Button size="sm" onClick={() => setShowForm(true)}>
            <Plus className="size-4" aria-hidden="true" /> Add question
          </Button>
        ) : null}
      </div>
      {showForm ? (
        <QuestionForm quizId={quiz.id} onDone={() => setShowForm(false)} />
      ) : null}
      {editingQuestion !== null ? (
        <QuestionForm
          quizId={quiz.id}
          questionId={editingQuestion.id}
          initialValues={editingQuestion}
          onDone={() => setEditingQuestion(null)}
        />
      ) : null}
      {actionError !== null ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {actionError}
        </p>
      ) : null}
      {questionsQuery.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : questions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No questions yet — add at least one before publishing this quiz.
        </p>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={onDragEnd}
        >
          <SortableContext
            items={questions.map((question) => questionDragId(question.id))}
            strategy={verticalListSortingStrategy}
          >
            <ul className="space-y-2">
              {questions.map((question) => (
                <SortableQuestionRow
                  key={question.id}
                  question={question}
                  onEdit={() => setEditingQuestion(question)}
                  onDelete={() => setDeletingQuestion(question)}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
      <ConfirmDialog
        open={deletingQuestion !== null}
        title="Delete question?"
        description={`“${deletingQuestion?.questionText ?? ''}” will be removed from this quiz. Attempts already submitted keep their recorded answers.`}
        confirmLabel="Delete question"
        destructive
        isPending={deleteQuestionMutation.isPending}
        onConfirm={() => {
          if (deletingQuestion !== null) {
            deleteQuestionMutation.mutate(deletingQuestion.id);
          }
        }}
        onCancel={() => setDeletingQuestion(null)}
      />
    </div>
  );
}

/** One quiz card in the builder list, with its question manager. */
function QuizCard({
  quiz,
  lessonTitle,
  expanded,
  onToggle,
}: {
  quiz: Quiz;
  lessonTitle?: string;
  expanded: boolean;
  onToggle: () => void;
}): ReactElement {
  const queryClient = useQueryClient();
  const [deletingQuiz, setDeletingQuiz] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const invalidateQuizzes = async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: ['courses', 'quizzes'] });
  };

  const transitionMutation = useMutation({
    mutationFn: (action: 'publish' | 'unpublish') => transitionQuiz(quiz.id, action),
    onSuccess: invalidateQuizzes,
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not change quiz status');
    },
  });

  const deleteQuizMutation = useMutation({
    mutationFn: () => deleteQuiz(quiz.id),
    onSuccess: invalidateQuizzes,
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not delete the quiz');
    },
  });

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="truncate">{quiz.title}</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {quiz.questionCount} {quiz.questionCount === 1 ? 'question' : 'questions'}
              {quiz.timeLimitMinutes !== null ? ` · ${quiz.timeLimitMinutes} min limit` : ' · Untimed'}
              {` · Pass at ${quiz.passingScorePercent}%`}
              {quiz.maxAttempts !== null ? ` · Max ${quiz.maxAttempts} attempts` : ' · Unlimited attempts'}
              {lessonTitle !== undefined ? ` · Lesson: ${lessonTitle}` : ' · Course quiz'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={quiz.status === 'published' ? 'default' : 'secondary'}>
              {quiz.status === 'published' ? 'Published' : 'Draft'}
            </Badge>
            {quiz.aiGenerated ? (
              <Badge variant="outline" title="This quiz was generated by AI — review its questions before publishing">
                <Sparkles className="mr-1 size-3" aria-hidden="true" />
                AI-generated
              </Badge>
            ) : null}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {quiz.description !== undefined ? (
          <p className="text-sm text-muted-foreground">{quiz.description}</p>
        ) : null}
        {actionError !== null ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {actionError}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onToggle}>
            {expanded ? (
              <>
                <ChevronUp className="size-4" aria-hidden="true" /> Hide questions
              </>
            ) : (
              <>
                <ChevronDown className="size-4" aria-hidden="true" /> Manage questions
              </>
            )}
          </Button>
          {quiz.status === 'draft' ? (
            <Button
              size="sm"
              disabled={transitionMutation.isPending || quiz.questionCount === 0}
              onClick={() => transitionMutation.mutate('publish')}
              title={quiz.questionCount === 0 ? 'Add at least one question first' : undefined}
            >
              Publish
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              disabled={transitionMutation.isPending}
              onClick={() => transitionMutation.mutate('unpublish')}
            >
              Unpublish
            </Button>
          )}
          <Link
            to={`/my-courses/${quiz.courseId}/quizzes/${quiz.id}/attempts`}
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            <BarChart3 className="size-4" aria-hidden="true" /> Attempts
          </Link>
          <Button variant="ghost" size="sm" onClick={() => setDeletingQuiz(true)}>
            <Trash2 className="size-4" aria-hidden="true" /> Delete
          </Button>
        </div>
        {expanded ? <QuestionManager quiz={quiz} /> : null}
        <ConfirmDialog
          open={deletingQuiz}
          title="Delete quiz?"
          description={`“${quiz.title}” and all its questions and attempts will be deleted. This cannot be undone.`}
          confirmLabel="Delete quiz"
          destructive
          isPending={deleteQuizMutation.isPending}
          onConfirm={() => deleteQuizMutation.mutate()}
          onCancel={() => setDeletingQuiz(false)}
        />
      </CardContent>
    </Card>
  );
}

/**
 * AI quiz generator (Sprint 6): pick a lesson, a question count and a
 * difficulty, and the AI drafts a quiz from that lesson's content. The
 * generated quiz is always a draft — the instructor reviews and edits
 * its questions in the builder below before publishing.
 */
function AiQuizGenerator({
  courseId,
  lessonTitles,
  onGenerated,
}: {
  courseId: string;
  lessonTitles: Map<string, string>;
  onGenerated: (quizId: string) => void;
}): ReactElement {
  const queryClient = useQueryClient();
  const [lessonId, setLessonId] = useState('');
  const [questionCount, setQuestionCount] = useState(5);
  const [difficulty, setDifficulty] = useState<AiDifficulty>('beginner');
  const [title, setTitle] = useState('');
  const [generatorError, setGeneratorError] = useState<string | null>(null);

  const generateMutation = useMutation({
    mutationFn: () =>
      generateQuizWithAi(courseId, {
        lessonId,
        questionCount,
        difficulty,
        title: title.trim() === '' ? undefined : title.trim(),
      }),
    onSuccess: async (response) => {
      setGeneratorError(null);
      await queryClient.invalidateQueries({ queryKey: ['courses', 'quizzes', courseId] });
      onGenerated(response.quiz.id);
    },
    onError: (error: unknown) => {
      setGeneratorError(
        error instanceof ApiError ? error.message : 'Could not generate the quiz',
      );
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-5 text-primary" aria-hidden="true" />
          Generate a quiz with AI
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (lessonId !== '') {
              generateMutation.mutate();
            }
          }}
          className="space-y-4"
          noValidate
        >
          <div className="space-y-1.5">
            <label htmlFor="ai-quiz-lesson" className="text-sm font-medium">
              Lesson to base the quiz on
            </label>
            <select
              id="ai-quiz-lesson"
              className="flex h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={lessonId}
              onChange={(event) => setLessonId(event.target.value)}
            >
              <option value="">Choose a lesson…</option>
              {[...lessonTitles.entries()].map(([id, lessonTitle]) => (
                <option key={id} value={id}>
                  {lessonTitle}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField
              label="Questions (1–10)"
              type="number"
              min={1}
              max={10}
              value={questionCount}
              onChange={(event) => setQuestionCount(Number(event.target.value) || 5)}
            />
            <div className="space-y-1.5">
              <label htmlFor="ai-quiz-difficulty" className="text-sm font-medium">
                Difficulty
              </label>
              <select
                id="ai-quiz-difficulty"
                className="flex h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={difficulty}
                onChange={(event) => setDifficulty(event.target.value as AiDifficulty)}
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>
            <FormField
              label="Quiz title (optional)"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              hint="Defaults to a title based on the lesson."
            />
          </div>
          <p className="text-xs text-muted-foreground">
            The quiz is created as a draft and marked AI-generated. Review its questions below
            before publishing — AI content can be wrong.
          </p>
          {generatorError !== null ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {generatorError}
            </p>
          ) : null}
          <Button
            type="submit"
            disabled={generateMutation.isPending || lessonId === ''}
          >
            <Sparkles className="size-4" aria-hidden="true" />
            {generateMutation.isPending ? 'Generating…' : 'Generate quiz'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

/**
 * Quiz builder: create quizzes for a course, manage their questions
 * (add/edit/reorder/delete by type), publish/unpublish, and open the
 * attempts analytics. Only the course owner (or an admin) reaches this
 * page — the route and the backend both enforce it.
 */
export function QuizBuilderPage(): ReactElement {
  const { courseId } = useParams<{ courseId: string }>();
  const queryClient = useQueryClient();
  const [showQuizForm, setShowQuizForm] = useState(false);
  const [showAiGenerator, setShowAiGenerator] = useState(false);
  const [expandedQuizId, setExpandedQuizId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const courseQuery = useQuery({
    queryKey: ['courses', 'detail', courseId],
    queryFn: () => getCourse(courseId as string),
    retry: false,
  });

  const quizzesQuery = useQuery({
    queryKey: ['courses', 'quizzes', courseId],
    queryFn: () => listCourseQuizzes(courseId as string),
    retry: false,
    enabled: courseQuery.isSuccess,
  });

  const curriculumQuery = useQuery({
    queryKey: ['courses', 'curriculum', courseId],
    queryFn: () => getCourseCurriculum(courseId as string),
    retry: false,
    enabled: courseQuery.isSuccess,
  });

  const quizForm = useForm<QuizFormValues>({
    resolver: zodResolver(quizFormSchema),
    defaultValues: {
      title: '',
      description: '',
      lessonId: '',
      timeLimitMinutes: null,
      passingScorePercent: 70,
      maxAttempts: null,
      shuffleQuestions: false,
      shuffleAnswers: false,
    },
  });

  const createQuizMutation = useMutation({
    mutationFn: (values: QuizFormValues) =>
      createQuiz(courseId as string, {
        title: values.title,
        description: values.description === '' ? undefined : values.description,
        lessonId: values.lessonId === '' ? undefined : values.lessonId,
        timeLimitMinutes: values.timeLimitMinutes ?? null,
        passingScorePercent: values.passingScorePercent,
        maxAttempts: values.maxAttempts ?? null,
        shuffleQuestions: values.shuffleQuestions,
        shuffleAnswers: values.shuffleAnswers,
      }),
    onSuccess: async () => {
      quizForm.reset();
      setShowQuizForm(false);
      await queryClient.invalidateQueries({ queryKey: ['courses', 'quizzes', courseId] });
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not create the quiz');
    },
  });

  const quizzes = quizzesQuery.data?.quizzes ?? [];
  const course = courseQuery.data?.course;
  const lessonTitles = new Map<string, string>();
  for (const section of curriculumQuery.data?.sections ?? []) {
    for (const lesson of section.lessons) {
      lessonTitles.set(lesson.id, `${section.title} — ${lesson.title}`);
    }
  }

  if (courseQuery.isPending || quizzesQuery.isPending) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (courseQuery.isError || course === undefined) {
    return (
      <EmptyState
        icon={Plus}
        title="Course not found"
        description="This course does not exist or you do not have access to manage it."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Quizzes</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {course.title} — build assessments, add questions and publish them for enrolled
            students.
          </p>
        </div>
        <div className="flex gap-2">
          {!showAiGenerator ? (
            <Button variant="outline" onClick={() => setShowAiGenerator(true)}>
              <Sparkles className="size-4" aria-hidden="true" /> Generate with AI
            </Button>
          ) : null}
          {!showQuizForm ? (
            <Button onClick={() => setShowQuizForm(true)}>
              <Plus className="size-4" aria-hidden="true" /> New quiz
            </Button>
          ) : null}
        </div>
      </div>

      {actionError !== null ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {actionError}
        </p>
      ) : null}

      {showAiGenerator ? (
        <AiQuizGenerator
          courseId={courseId as string}
          lessonTitles={lessonTitles}
          onGenerated={(quizId) => {
            setShowAiGenerator(false);
            setExpandedQuizId(quizId);
          }}
        />
      ) : null}

      {showQuizForm ? (
        <Card>
          <CardHeader>
            <CardTitle>New quiz</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(event) => void quizForm.handleSubmit((values) => createQuizMutation.mutate(values))(event)}
              className="space-y-4"
              noValidate
            >
              <FormField
                label="Title"
                {...quizForm.register('title')}
                error={quizForm.formState.errors.title?.message}
              />
              <FormField
                label="Description"
                {...quizForm.register('description')}
                error={quizForm.formState.errors.description?.message}
              />
              <div className="space-y-1.5">
                <label htmlFor="quiz-lesson" className="text-sm font-medium">
                  Lesson (optional — leave empty for a course quiz)
                </label>
                <select
                  id="quiz-lesson"
                  className="flex h-10 w-full rounded-md border bg-background px-3 text-sm"
                  {...quizForm.register('lessonId')}
                >
                  <option value="">Course quiz (no specific lesson)</option>
                  {[...lessonTitles.entries()].map(([lessonId, lessonTitle]) => (
                    <option key={lessonId} value={lessonId}>
                      {lessonTitle}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <FormField
                  label="Time limit (minutes, empty = untimed)"
                  type="number"
                  min={1}
                  max={600}
                  {...quizForm.register('timeLimitMinutes', {
                    setValueAs: (value: string) =>
                      value === '' ? null : Number(value),
                  })}
                  error={quizForm.formState.errors.timeLimitMinutes?.message}
                />
                <FormField
                  label="Passing score (%)"
                  type="number"
                  min={0}
                  max={100}
                  {...quizForm.register('passingScorePercent', { valueAsNumber: true })}
                  error={quizForm.formState.errors.passingScorePercent?.message}
                />
                <FormField
                  label="Max attempts (empty = unlimited)"
                  type="number"
                  min={1}
                  max={100}
                  {...quizForm.register('maxAttempts', {
                    setValueAs: (value: string) =>
                      value === '' ? null : Number(value),
                  })}
                  error={quizForm.formState.errors.maxAttempts?.message}
                />
              </div>
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" {...quizForm.register('shuffleQuestions')} />
                  Shuffle questions
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" {...quizForm.register('shuffleAnswers')} />
                  Shuffle answers
                </label>
              </div>
              <div className="flex gap-2">
                <Button type="submit" disabled={createQuizMutation.isPending}>
                  Create quiz
                </Button>
                <Button type="button" variant="outline" onClick={() => setShowQuizForm(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {quizzes.length === 0 ? (
        <EmptyState
          icon={Plus}
          title="No quizzes yet"
          description="Create your first quiz — add questions, then publish it so enrolled students can take it."
        />
      ) : (
        <div className="space-y-4">
          {quizzes.map((quiz) => (
            <QuizCard
              key={quiz.id}
              quiz={quiz}
              lessonTitle={
                quiz.lessonId === undefined ? undefined : lessonTitles.get(quiz.lessonId)
              }
              expanded={expandedQuizId === quiz.id}
              onToggle={() =>
                setExpandedQuizId((current) => (current === quiz.id ? null : quiz.id))
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
