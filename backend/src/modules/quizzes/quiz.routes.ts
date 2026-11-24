import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { validateBody, validateQuery } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  abandonAttempt,
  createQuestion,
  createQuiz,
  deleteQuestion,
  deleteQuiz,
  getAttempt,
  getQuiz,
  listAvailableQuizzes,
  listCourseQuizzes,
  listMyAttempts,
  listMyAttemptsForQuiz,
  listQuizAttempts,
  listQuizQuestions,
  publishQuiz,
  reorderQuestions,
  startAttempt,
  submitAttempt,
  unpublishQuiz,
  updateQuestion,
  updateQuiz,
} from './quiz.controller';
import {
  attemptListQuerySchema,
  createQuestionSchema,
  createQuizSchema,
  myAttemptListQuerySchema,
  reorderQuestionsSchema,
  submitAttemptSchema,
  updateQuestionSchema,
  updateQuizSchema,
} from './quiz.validators';

/**
 * Course-scoped quiz routes, mounted under /api/v1/courses.
 * Quiz management is instructor/admin (ownership checked in the
 * service); the available list is for enrolled students only.
 * Route order matters: `/available` is registered before `/:quizId`
 * routes on the quiz router, and here the two course-scoped GETs are
 * distinct paths, so no id can swallow "available".
 */
export const quizCourseRoutes = Router();

quizCourseRoutes.post(
  '/:courseId/quizzes',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateBody(createQuizSchema),
  asyncHandler(createQuiz),
);

quizCourseRoutes.get(
  '/:courseId/quizzes',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(listCourseQuizzes),
);

quizCourseRoutes.get(
  '/:courseId/quizzes/available',
  asyncHandler(authenticate),
  requireRole('student'),
  asyncHandler(listAvailableQuizzes),
);

/**
 * Quiz-scoped routes, mounted under /api/v1/quizzes.
 * `/attempts/my` is registered before the instructor analytics list so
 * the literal "my" is never mistaken for a pagination concern — the two
 * routes differ in path shape, but the order keeps intent explicit.
 */
export const quizRoutes = Router();

quizRoutes.get(
  '/:quizId',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(getQuiz),
);

quizRoutes.patch(
  '/:quizId',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateBody(updateQuizSchema),
  asyncHandler(updateQuiz),
);

quizRoutes.delete(
  '/:quizId',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(deleteQuiz),
);

quizRoutes.post(
  '/:quizId/publish',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(publishQuiz),
);

quizRoutes.post(
  '/:quizId/unpublish',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(unpublishQuiz),
);

quizRoutes.post(
  '/:quizId/questions',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateBody(createQuestionSchema),
  asyncHandler(createQuestion),
);

quizRoutes.get(
  '/:quizId/questions',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(listQuizQuestions),
);

quizRoutes.post(
  '/:quizId/questions/reorder',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateBody(reorderQuestionsSchema),
  asyncHandler(reorderQuestions),
);

quizRoutes.post(
  '/:quizId/attempts',
  asyncHandler(authenticate),
  requireRole('student'),
  asyncHandler(startAttempt),
);

quizRoutes.get(
  '/:quizId/attempts/my',
  asyncHandler(authenticate),
  requireRole('student'),
  validateQuery(attemptListQuerySchema),
  asyncHandler(listMyAttemptsForQuiz),
);

quizRoutes.get(
  '/:quizId/attempts',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateQuery(attemptListQuerySchema),
  asyncHandler(listQuizAttempts),
);

/** Question routes, mounted under /api/v1/questions. */
export const questionRoutes = Router();

questionRoutes.patch(
  '/:questionId',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateBody(updateQuestionSchema),
  asyncHandler(updateQuestion),
);

questionRoutes.delete(
  '/:questionId',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(deleteQuestion),
);

/**
 * Attempt routes, mounted under /api/v1/attempts.
 * `/my` is registered before `/:attemptId` so "my" is never mistaken
 * for an attempt id.
 */
export const attemptRoutes = Router();

attemptRoutes.get(
  '/my',
  asyncHandler(authenticate),
  requireRole('student'),
  validateQuery(myAttemptListQuerySchema),
  asyncHandler(listMyAttempts),
);

attemptRoutes.get(
  '/:attemptId',
  asyncHandler(authenticate),
  asyncHandler(getAttempt),
);

attemptRoutes.post(
  '/:attemptId/submit',
  asyncHandler(authenticate),
  requireRole('student'),
  validateBody(submitAttemptSchema),
  asyncHandler(submitAttempt),
);

attemptRoutes.post(
  '/:attemptId/abandon',
  asyncHandler(authenticate),
  requireRole('student'),
  asyncHandler(abandonAttempt),
);
