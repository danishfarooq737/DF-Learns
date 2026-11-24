import { apiRequest } from '@/lib/api-client';
import type {
  AnswerValue,
  AttemptInProgress,
  AttemptListResponse,
  AttemptReview,
  AttemptStatus,
  AttemptSummary,
  AvailableQuiz,
  Quiz,
  QuizAnalyticsResponse,
  QuizDetailResponse,
  QuizQuestion,
} from '@/types/api';

export interface CreateQuizInput {
  title: string;
  description?: string;
  lessonId?: string;
  timeLimitMinutes?: number | null;
  passingScorePercent: number;
  maxAttempts?: number | null;
  shuffleQuestions: boolean;
  shuffleAnswers: boolean;
}

export interface UpdateQuizInput {
  title?: string;
  description?: string | null;
  lessonId?: string | null;
  timeLimitMinutes?: number | null;
  passingScorePercent?: number;
  maxAttempts?: number | null;
  shuffleQuestions?: boolean;
  shuffleAnswers?: boolean;
}

export interface CreateQuestionInput {
  type: QuizQuestion['type'];
  questionText: string;
  options?: { text: string }[];
  correctOptionIndex?: number;
  correctOptionIndexes?: number[];
  correctBoolean?: boolean;
  correctAnswerText?: string;
  acceptedKeywords?: string[];
  points: number;
  explanation?: string;
}

export interface UpdateQuestionInput {
  type?: QuizQuestion['type'];
  questionText?: string;
  options?: { text: string }[];
  correctOptionIndex?: number | null;
  correctOptionIndexes?: number[] | null;
  correctBoolean?: boolean | null;
  correctAnswerText?: string | null;
  acceptedKeywords?: string[] | null;
  points?: number;
  explanation?: string | null;
}

export interface SubmitAnswersInput {
  answers: Array<{ questionId: string; selectedAnswer: AnswerValue }>;
}

/** Builds a query string, skipping undefined / empty values. */
function buildQueryString(params: object): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string' && value !== '') {
      searchParams.set(key, value);
    } else if (typeof value === 'number') {
      searchParams.set(key, String(value));
    }
  }
  const query = searchParams.toString();
  return query === '' ? '' : `?${query}`;
}

/** POST /api/v1/courses/:courseId/quizzes — creates a draft quiz. */
export async function createQuiz(
  courseId: string,
  input: CreateQuizInput,
): Promise<{ quiz: Quiz }> {
  return apiRequest<{ quiz: Quiz }>(`/courses/${courseId}/quizzes`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** GET /api/v1/courses/:courseId/quizzes — the instructor's builder list. */
export async function listCourseQuizzes(courseId: string): Promise<{ quizzes: Quiz[] }> {
  return apiRequest<{ quizzes: Quiz[] }>(`/courses/${courseId}/quizzes`);
}

/** GET /api/v1/courses/:courseId/quizzes/available — published quizzes an enrolled student may take. */
export async function listAvailableQuizzes(
  courseId: string,
): Promise<{ quizzes: AvailableQuiz[] }> {
  return apiRequest<{ quizzes: AvailableQuiz[] }>(`/courses/${courseId}/quizzes/available`);
}

/** GET /api/v1/quizzes/:quizId — full instructor detail with questions and answers. */
export async function getQuiz(quizId: string): Promise<QuizDetailResponse> {
  return apiRequest<QuizDetailResponse>(`/quizzes/${quizId}`);
}

/** PATCH /api/v1/quizzes/:quizId — owner instructor or admin. */
export async function updateQuiz(
  quizId: string,
  input: UpdateQuizInput,
): Promise<{ quiz: Quiz }> {
  return apiRequest<{ quiz: Quiz }>(`/quizzes/${quizId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/** DELETE /api/v1/quizzes/:quizId — owner/admin; deletes questions and attempts too. */
export async function deleteQuiz(quizId: string): Promise<{ deleted: boolean }> {
  return apiRequest<{ deleted: boolean }>(`/quizzes/${quizId}`, { method: 'DELETE' });
}

/** POST /api/v1/quizzes/:quizId/publish|unpublish. */
export async function transitionQuiz(
  quizId: string,
  action: 'publish' | 'unpublish',
): Promise<{ quiz: Quiz }> {
  return apiRequest<{ quiz: Quiz }>(`/quizzes/${quizId}/${action}`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

/** POST /api/v1/quizzes/:quizId/questions — appends a question at the end. */
export async function createQuestion(
  quizId: string,
  input: CreateQuestionInput,
): Promise<{ question: QuizQuestion }> {
  return apiRequest<{ question: QuizQuestion }>(`/quizzes/${quizId}/questions`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** GET /api/v1/quizzes/:quizId/questions — the instructor's question list, with answers. */
export async function listQuizQuestions(quizId: string): Promise<{ questions: QuizQuestion[] }> {
  return apiRequest<{ questions: QuizQuestion[] }>(`/quizzes/${quizId}/questions`);
}

/** PATCH /api/v1/questions/:questionId — owner instructor or admin. */
export async function updateQuestion(
  questionId: string,
  input: UpdateQuestionInput,
): Promise<{ question: QuizQuestion }> {
  return apiRequest<{ question: QuizQuestion }>(`/questions/${questionId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/** DELETE /api/v1/questions/:questionId. */
export async function deleteQuestion(questionId: string): Promise<{ deleted: boolean }> {
  return apiRequest<{ deleted: boolean }>(`/questions/${questionId}`, { method: 'DELETE' });
}

/** POST /api/v1/quizzes/:quizId/questions/reorder — persists a new question order. */
export async function reorderQuestions(
  quizId: string,
  questionIds: string[],
): Promise<{ questions: QuizQuestion[] }> {
  return apiRequest<{ questions: QuizQuestion[] }>(`/quizzes/${quizId}/questions/reorder`, {
    method: 'POST',
    body: JSON.stringify({ questionIds }),
  });
}

/** POST /api/v1/quizzes/:quizId/attempts — starts an attempt (student only). */
export async function startAttempt(quizId: string): Promise<{ attempt: AttemptInProgress }> {
  return apiRequest<{ attempt: AttemptInProgress }>(`/quizzes/${quizId}/attempts`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

/** GET /api/v1/quizzes/:quizId/attempts/my — the student's own attempts for one quiz. */
export async function listMyAttemptsForQuiz(
  quizId: string,
  params: { page?: number; limit?: number } = {},
): Promise<AttemptListResponse> {
  return apiRequest<AttemptListResponse>(
    `/quizzes/${quizId}/attempts/my${buildQueryString(params)}`,
  );
}

/** GET /api/v1/quizzes/:quizId/attempts — instructor analytics + roster. */
export async function listQuizAttempts(
  quizId: string,
  params: { page?: number; limit?: number } = {},
): Promise<QuizAnalyticsResponse> {
  return apiRequest<QuizAnalyticsResponse>(
    `/quizzes/${quizId}/attempts${buildQueryString(params)}`,
  );
}

/** GET /api/v1/attempts/my — the student's attempts across all quizzes. */
export async function listMyAttempts(
  params: { status?: AttemptStatus; page?: number; limit?: number } = {},
): Promise<AttemptListResponse> {
  return apiRequest<AttemptListResponse>(`/attempts/my${buildQueryString(params)}`);
}

/** GET /api/v1/attempts/:attemptId — live attempt, review, or summary. */
export async function getAttempt(
  attemptId: string,
): Promise<{ attempt: AttemptInProgress | AttemptReview | AttemptSummary }> {
  return apiRequest<{ attempt: AttemptInProgress | AttemptReview | AttemptSummary }>(
    `/attempts/${attemptId}`,
  );
}

/** POST /api/v1/attempts/:attemptId/submit — scores the answers server-side. */
export async function submitAttempt(
  attemptId: string,
  input: SubmitAnswersInput,
): Promise<{ attempt: AttemptReview }> {
  return apiRequest<{ attempt: AttemptReview }>(`/attempts/${attemptId}/submit`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** POST /api/v1/attempts/:attemptId/abandon — the student gives up. */
export async function abandonAttempt(attemptId: string): Promise<{ attempt: AttemptSummary }> {
  return apiRequest<{ attempt: AttemptSummary }>(`/attempts/${attemptId}/abandon`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}
