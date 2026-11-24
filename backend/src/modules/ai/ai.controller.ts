import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { requireAuthenticatedUserId } from '../../utils/requestUser';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import {
  chatWithAssistant as chatWithAssistantService,
  generateLessonSummary as generateLessonSummaryService,
  generateQuizForCourse as generateQuizForCourseService,
  getAdminAiUsage as getAdminAiUsageService,
  getLessonSummary as getLessonSummaryService,
  getMyAiUsage as getMyAiUsageService,
  type AiViewer,
} from './ai.service';
import type { AssistantChatInput, GenerateQuizInput } from './ai.validators';

/** The viewer for ownership checks: the authenticated user, or anonymous. */
function viewerFrom(request: Request): AiViewer {
  const user = request.user as AuthenticatedUser | undefined;
  return user === undefined ? undefined : { id: user.id, role: user.role };
}

/** POST /api/v1/courses/:courseId/ai/generate-quiz — owning instructor or admin. */
export async function generateQuiz(request: Request, response: Response): Promise<void> {
  const courseId = request.params.courseId as string;
  const input = request.body as GenerateQuizInput;
  const result = await generateQuizForCourseService(courseId, viewerFrom(request), input);
  sendSuccess(response, 201, result, 'AI quiz generated — review it before publishing');
}

/** GET /api/v1/courses/:courseId/lessons/:lessonId/ai/summary — the cached summary, if any. */
export async function getLessonSummary(request: Request, response: Response): Promise<void> {
  const courseId = request.params.courseId as string;
  const lessonId = request.params.lessonId as string;
  const result = await getLessonSummaryService(courseId, lessonId, viewerFrom(request));
  sendSuccess(response, 200, { summary: result }, 'Lesson summary retrieved');
}

/** POST /api/v1/courses/:courseId/lessons/:lessonId/ai/summary — generate when none is cached. */
export async function generateLessonSummary(
  request: Request,
  response: Response,
): Promise<void> {
  const courseId = request.params.courseId as string;
  const lessonId = request.params.lessonId as string;
  const result = await generateLessonSummaryService(courseId, lessonId, viewerFrom(request), false);
  sendSuccess(response, 200, { summary: result }, 'Lesson summary ready');
}

/** POST /api/v1/courses/:courseId/lessons/:lessonId/ai/summary/refresh — always regenerate. */
export async function refreshLessonSummary(
  request: Request,
  response: Response,
): Promise<void> {
  const courseId = request.params.courseId as string;
  const lessonId = request.params.lessonId as string;
  const result = await generateLessonSummaryService(courseId, lessonId, viewerFrom(request), true);
  sendSuccess(response, 200, { summary: result }, 'Lesson summary refreshed');
}

/** POST /api/v1/ai/assistant/chat — the learning assistant (enrolled students only). */
export async function chatWithAssistant(request: Request, response: Response): Promise<void> {
  const studentId = requireAuthenticatedUserId(request);
  const input = request.body as AssistantChatInput;
  const result = await chatWithAssistantService(studentId, input);
  sendSuccess(response, 200, { chat: result }, 'Assistant answer ready');
}

/** GET /api/v1/ai/usage/my — the student's own usage, grouped by feature. */
export async function getMyAiUsage(request: Request, response: Response): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const result = await getMyAiUsageService(userId);
  sendSuccess(response, 200, result, 'AI usage retrieved');
}

/** GET /api/v1/admin/ai/usage — aggregate usage across all users. */
export async function getAdminAiUsage(_request: Request, response: Response): Promise<void> {
  const result = await getAdminAiUsageService();
  sendSuccess(response, 200, result, 'AI usage retrieved');
}
