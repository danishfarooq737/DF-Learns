import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { requireAuthenticatedUserId } from '../../utils/requestUser';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import {
  abandonAttempt as abandonAttemptService,
  createQuestion as createQuestionService,
  createQuiz as createQuizService,
  deleteQuestion as deleteQuestionService,
  deleteQuiz as deleteQuizService,
  getAttempt as getAttemptService,
  getQuiz as getQuizService,
  listAvailableQuizzes as listAvailableQuizzesService,
  listCourseQuizzes as listCourseQuizzesService,
  listMyAttempts as listMyAttemptsService,
  listMyAttemptsForQuiz as listMyAttemptsForQuizService,
  listQuizAttempts as listQuizAttemptsService,
  listQuizQuestions as listQuizQuestionsService,
  publishQuiz as publishQuizService,
  reorderQuestions as reorderQuestionsService,
  startAttempt as startAttemptService,
  submitAttempt as submitAttemptService,
  unpublishQuiz as unpublishQuizService,
  updateQuestion as updateQuestionService,
  updateQuiz as updateQuizService,
  type QuizViewer,
} from './quiz.service';
import type {
  AttemptListQuery,
  CreateQuestionInput,
  CreateQuizInput,
  MyAttemptListQuery,
  ReorderQuestionsInput,
  SubmitAttemptInput,
  UpdateQuestionInput,
  UpdateQuizInput,
} from './quiz.validators';

/** Reads the validated query from the request (set by validateQuery). */
function validatedQuery<T>(request: Request): T {
  return request.validatedQuery as T;
}

/** The viewer for ownership checks: the authenticated user, or anonymous. */
function viewerFrom(request: Request): QuizViewer {
  const user = request.user as AuthenticatedUser | undefined;
  return user === undefined ? undefined : { id: user.id, role: user.role };
}

/** POST /api/v1/courses/:courseId/quizzes — creates a draft quiz. */
export async function createQuiz(request: Request, response: Response): Promise<void> {
  const courseId = request.params.courseId as string;
  const input = request.body as CreateQuizInput;
  const quiz = await createQuizService(courseId, viewerFrom(request), input);
  sendSuccess(response, 201, { quiz }, 'Quiz created');
}

/** GET /api/v1/courses/:courseId/quizzes — the instructor's builder list. */
export async function listCourseQuizzes(request: Request, response: Response): Promise<void> {
  const courseId = request.params.courseId as string;
  const result = await listCourseQuizzesService(courseId, viewerFrom(request));
  sendSuccess(response, 200, result, 'Quizzes retrieved');
}

/** GET /api/v1/courses/:courseId/quizzes/available — published quizzes an enrolled student may take. */
export async function listAvailableQuizzes(
  request: Request,
  response: Response,
): Promise<void> {
  const courseId = request.params.courseId as string;
  const studentId = requireAuthenticatedUserId(request);
  const result = await listAvailableQuizzesService(courseId, studentId);
  sendSuccess(response, 200, result, 'Available quizzes retrieved');
}

/** GET /api/v1/quizzes/:quizId — full instructor detail with questions and answers. */
export async function getQuiz(request: Request, response: Response): Promise<void> {
  const quizId = request.params.quizId as string;
  const result = await getQuizService(quizId, viewerFrom(request));
  sendSuccess(response, 200, result, 'Quiz retrieved');
}

/** PATCH /api/v1/quizzes/:quizId — owner instructor or admin. */
export async function updateQuiz(request: Request, response: Response): Promise<void> {
  const quizId = request.params.quizId as string;
  const input = request.body as UpdateQuizInput;
  const quiz = await updateQuizService(quizId, viewerFrom(request), input);
  sendSuccess(response, 200, { quiz }, 'Quiz updated');
}

/** DELETE /api/v1/quizzes/:quizId — owner/admin; deletes questions and attempts too. */
export async function deleteQuiz(request: Request, response: Response): Promise<void> {
  const quizId = request.params.quizId as string;
  const result = await deleteQuizService(quizId, viewerFrom(request));
  sendSuccess(response, 200, result, 'Quiz deleted');
}

/** POST /api/v1/quizzes/:quizId/publish — needs at least one question. */
export async function publishQuiz(request: Request, response: Response): Promise<void> {
  const quizId = request.params.quizId as string;
  const quiz = await publishQuizService(quizId, viewerFrom(request));
  sendSuccess(response, 200, { quiz }, 'Quiz published');
}

/** POST /api/v1/quizzes/:quizId/unpublish — back to draft. */
export async function unpublishQuiz(request: Request, response: Response): Promise<void> {
  const quizId = request.params.quizId as string;
  const quiz = await unpublishQuizService(quizId, viewerFrom(request));
  sendSuccess(response, 200, { quiz }, 'Quiz unpublished');
}

/** POST /api/v1/quizzes/:quizId/questions — appends a question at the end. */
export async function createQuestion(request: Request, response: Response): Promise<void> {
  const quizId = request.params.quizId as string;
  const input = request.body as CreateQuestionInput;
  const question = await createQuestionService(quizId, viewerFrom(request), input);
  sendSuccess(response, 201, { question }, 'Question created');
}

/** GET /api/v1/quizzes/:quizId/questions — the instructor's question list, with answers. */
export async function listQuizQuestions(request: Request, response: Response): Promise<void> {
  const quizId = request.params.quizId as string;
  const questions = await listQuizQuestionsService(quizId, viewerFrom(request));
  sendSuccess(response, 200, { questions }, 'Questions retrieved');
}

/** PATCH /api/v1/questions/:questionId — owner instructor or admin. */
export async function updateQuestion(request: Request, response: Response): Promise<void> {
  const questionId = request.params.questionId as string;
  const input = request.body as UpdateQuestionInput;
  const question = await updateQuestionService(questionId, viewerFrom(request), input);
  sendSuccess(response, 200, { question }, 'Question updated');
}

/** DELETE /api/v1/questions/:questionId — owner instructor or admin. */
export async function deleteQuestion(request: Request, response: Response): Promise<void> {
  const questionId = request.params.questionId as string;
  const result = await deleteQuestionService(questionId, viewerFrom(request));
  sendSuccess(response, 200, result, 'Question deleted');
}

/** POST /api/v1/quizzes/:quizId/questions/reorder — persists a new question order. */
export async function reorderQuestions(request: Request, response: Response): Promise<void> {
  const quizId = request.params.quizId as string;
  const input = request.body as ReorderQuestionsInput;
  const questions = await reorderQuestionsService(quizId, viewerFrom(request), input.questionIds);
  sendSuccess(response, 200, { questions }, 'Questions reordered');
}

/** POST /api/v1/quizzes/:quizId/attempts — starts an attempt (student only). */
export async function startAttempt(request: Request, response: Response): Promise<void> {
  const quizId = request.params.quizId as string;
  const studentId = requireAuthenticatedUserId(request);
  const attempt = await startAttemptService(quizId, studentId);
  sendSuccess(response, 201, { attempt }, 'Attempt started');
}

/** GET /api/v1/quizzes/:quizId/attempts/my — the student's own attempts for one quiz. */
export async function listMyAttemptsForQuiz(
  request: Request,
  response: Response,
): Promise<void> {
  const quizId = request.params.quizId as string;
  const studentId = requireAuthenticatedUserId(request);
  const query = validatedQuery<AttemptListQuery>(request);
  const result = await listMyAttemptsForQuizService(quizId, studentId, query);
  sendSuccess(response, 200, result, 'Your attempts retrieved');
}

/** GET /api/v1/quizzes/:quizId/attempts — instructor analytics + roster. */
export async function listQuizAttempts(request: Request, response: Response): Promise<void> {
  const quizId = request.params.quizId as string;
  const query = validatedQuery<AttemptListQuery>(request);
  const result = await listQuizAttemptsService(quizId, viewerFrom(request), query);
  sendSuccess(response, 200, result, 'Quiz attempts retrieved');
}

/** GET /api/v1/attempts/my — the student's attempts across all quizzes. */
export async function listMyAttempts(request: Request, response: Response): Promise<void> {
  const studentId = requireAuthenticatedUserId(request);
  const query = validatedQuery<MyAttemptListQuery>(request);
  const result = await listMyAttemptsService(studentId, query);
  sendSuccess(response, 200, result, 'Your attempts retrieved');
}

/** GET /api/v1/attempts/:attemptId — live attempt, review, or summary. */
export async function getAttempt(request: Request, response: Response): Promise<void> {
  const attemptId = request.params.attemptId as string;
  const attempt = await getAttemptService(attemptId, viewerFrom(request));
  sendSuccess(response, 200, { attempt }, 'Attempt retrieved');
}

/** POST /api/v1/attempts/:attemptId/submit — scores the answers server-side. */
export async function submitAttempt(request: Request, response: Response): Promise<void> {
  const attemptId = request.params.attemptId as string;
  const studentId = requireAuthenticatedUserId(request);
  const input = request.body as SubmitAttemptInput;
  const attempt = await submitAttemptService(attemptId, studentId, input);
  sendSuccess(response, 200, { attempt }, 'Attempt submitted');
}

/** POST /api/v1/attempts/:attemptId/abandon — the student gives up. */
export async function abandonAttempt(request: Request, response: Response): Promise<void> {
  const attemptId = request.params.attemptId as string;
  const studentId = requireAuthenticatedUserId(request);
  const attempt = await abandonAttemptService(attemptId, studentId);
  sendSuccess(response, 200, { attempt }, 'Attempt abandoned');
}
