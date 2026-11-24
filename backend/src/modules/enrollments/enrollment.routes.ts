import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { validateBody, validateQuery } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  enrollInCourse,
  getCourseProgress,
  getEnrollmentStatus,
  getLessonContent,
  listCourseEnrollments,
  listMyEnrollments,
  updateLessonProgress,
  withdrawFromCourse,
} from './enrollment.controller';
import {
  courseEnrollmentListQuerySchema,
  myEnrollmentListQuerySchema,
  progressUpdateSchema,
} from './enrollment.validators';

/**
 * Course-scoped enrollment routes, mounted under /api/v1/courses.
 * Enroll/withdraw/progress are student-only; the roster is the owning
 * instructor or an admin (ownership checked in the service); lesson
 * content is gated in the service (enrolled student, owner, or admin).
 */
export const enrollmentCourseRoutes = Router();

enrollmentCourseRoutes.post(
  '/:courseId/enroll',
  asyncHandler(authenticate),
  requireRole('student'),
  asyncHandler(enrollInCourse),
);

enrollmentCourseRoutes.post(
  '/:courseId/withdraw',
  asyncHandler(authenticate),
  requireRole('student'),
  asyncHandler(withdrawFromCourse),
);

enrollmentCourseRoutes.get(
  '/:courseId/enrollment',
  asyncHandler(authenticate),
  requireRole('student'),
  asyncHandler(getEnrollmentStatus),
);

enrollmentCourseRoutes.get(
  '/:courseId/enrollments',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateQuery(courseEnrollmentListQuerySchema),
  asyncHandler(listCourseEnrollments),
);

enrollmentCourseRoutes.get(
  '/:courseId/lessons/:lessonId/content',
  asyncHandler(authenticate),
  asyncHandler(getLessonContent),
);

enrollmentCourseRoutes.post(
  '/:courseId/lessons/:lessonId/progress',
  asyncHandler(authenticate),
  requireRole('student'),
  validateBody(progressUpdateSchema),
  asyncHandler(updateLessonProgress),
);

enrollmentCourseRoutes.get(
  '/:courseId/progress',
  asyncHandler(authenticate),
  requireRole('student'),
  asyncHandler(getCourseProgress),
);

/** Student's own enrollment list, mounted under /api/v1/enrollments. */
export const myEnrollmentRoutes = Router();

myEnrollmentRoutes.get(
  '/my',
  asyncHandler(authenticate),
  requireRole('student'),
  validateQuery(myEnrollmentListQuerySchema),
  asyncHandler(listMyEnrollments),
);
