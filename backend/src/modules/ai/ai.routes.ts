import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { validateBody } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  chatWithAssistant,
  generateLessonSummary,
  generateQuiz,
  getAdminAiUsage,
  getLessonSummary,
  getMyAiUsage,
  refreshLessonSummary,
} from './ai.controller';
import { assistantChatSchema, generateQuizSchema } from './ai.validators';

/**
 * Course-scoped AI routes, mounted under /api/v1/courses.
 * Quiz generation is instructor/admin (ownership checked in the
 * service); lesson summaries use the same gating as lesson content
 * (enrolled student / owner / admin, enforced in the service).
 */
export const aiCourseRoutes = Router();

aiCourseRoutes.post(
  '/:courseId/ai/generate-quiz',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateBody(generateQuizSchema),
  asyncHandler(generateQuiz),
);

aiCourseRoutes.get(
  '/:courseId/lessons/:lessonId/ai/summary',
  asyncHandler(authenticate),
  asyncHandler(getLessonSummary),
);

aiCourseRoutes.post(
  '/:courseId/lessons/:lessonId/ai/summary',
  asyncHandler(authenticate),
  asyncHandler(generateLessonSummary),
);

aiCourseRoutes.post(
  '/:courseId/lessons/:lessonId/ai/summary/refresh',
  asyncHandler(authenticate),
  asyncHandler(refreshLessonSummary),
);

/** Assistant + own usage, mounted under /api/v1/ai. */
export const aiRoutes = Router();

aiRoutes.post(
  '/assistant/chat',
  asyncHandler(authenticate),
  requireRole('student'),
  validateBody(assistantChatSchema),
  asyncHandler(chatWithAssistant),
);

aiRoutes.get('/usage/my', asyncHandler(authenticate), asyncHandler(getMyAiUsage));

/** Admin aggregate usage, mounted under /api/v1/admin/ai. */
export const adminAiRoutes = Router();

adminAiRoutes.get(
  '/usage',
  asyncHandler(authenticate),
  requireRole('admin'),
  asyncHandler(getAdminAiUsage),
);
