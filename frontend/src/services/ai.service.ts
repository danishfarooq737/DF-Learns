import { apiRequest } from '@/lib/api-client';
import type {
  AdminAiUsageResponse,
  AssistantChatResponse,
  GenerateQuizRequest,
  GenerateQuizResponse,
  LessonSummary,
  MyAiUsageResponse,
} from '@/types/api';

/**
 * AI feature service (Sprint 6). Every call goes through the backend —
 * the frontend never talks to an AI provider directly and never holds
 * an API key. When the provider is not configured the backend answers
 * 503 AI_NOT_CONFIGURED, surfaced to the user as a plain error message.
 */

/** POST /api/v1/courses/:courseId/ai/generate-quiz — draft quiz from one lesson. */
export async function generateQuizWithAi(
  courseId: string,
  input: GenerateQuizRequest,
): Promise<GenerateQuizResponse> {
  return apiRequest<GenerateQuizResponse>(`/courses/${courseId}/ai/generate-quiz`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** GET /api/v1/courses/:courseId/lessons/:lessonId/ai/summary — cached summary, if any. */
export async function getLessonSummary(
  courseId: string,
  lessonId: string,
): Promise<{ summary: LessonSummary }> {
  return apiRequest<{ summary: LessonSummary }>(
    `/courses/${courseId}/lessons/${lessonId}/ai/summary`,
  );
}

/** POST /api/v1/courses/:courseId/lessons/:lessonId/ai/summary — generate when none is cached. */
export async function generateLessonSummary(
  courseId: string,
  lessonId: string,
): Promise<{ summary: LessonSummary }> {
  return apiRequest<{ summary: LessonSummary }>(
    `/courses/${courseId}/lessons/${lessonId}/ai/summary`,
    { method: 'POST', body: JSON.stringify({}) },
  );
}

/** POST /api/v1/courses/:courseId/lessons/:lessonId/ai/summary/refresh — always regenerate. */
export async function refreshLessonSummary(
  courseId: string,
  lessonId: string,
): Promise<{ summary: LessonSummary }> {
  return apiRequest<{ summary: LessonSummary }>(
    `/courses/${courseId}/lessons/${lessonId}/ai/summary/refresh`,
    { method: 'POST', body: JSON.stringify({}) },
  );
}

/** POST /api/v1/ai/assistant/chat — the learning assistant (enrolled students only). */
export async function chatWithAssistant(
  question: string,
  courseId?: string,
): Promise<{ chat: AssistantChatResponse }> {
  return apiRequest<{ chat: AssistantChatResponse }>('/ai/assistant/chat', {
    method: 'POST',
    body: JSON.stringify(
      courseId === undefined ? { question } : { question, courseId },
    ),
  });
}

/** GET /api/v1/ai/usage/my — the user's own usage, grouped by feature. */
export async function getMyAiUsage(): Promise<MyAiUsageResponse> {
  return apiRequest<MyAiUsageResponse>('/ai/usage/my');
}

/** GET /api/v1/admin/ai/usage — aggregate usage across all users (admins only). */
export async function getAdminAiUsage(): Promise<AdminAiUsageResponse> {
  return apiRequest<AdminAiUsageResponse>('/admin/ai/usage');
}
