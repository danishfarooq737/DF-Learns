import { Router } from 'express';
import { authenticate, optionalAuthenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { validateBody, validateQuery } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  approveCourse,
  archiveCourse,
  createCourse,
  deleteCourse,
  getCourse,
  listAdminCourseList,
  listCourses,
  listMyCourses,
  publishCourse,
  rejectCourse,
  submitCourse,
  unpublishCourse,
  updateCourse,
} from './course.controller';
import {
  adminCourseListQuerySchema,
  courseListQuerySchema,
  createCourseSchema,
  instructorCourseListQuerySchema,
  rejectCourseSchema,
  updateCourseSchema,
} from './course.validators';

export const courseRoutes = Router();

/**
 * Course routes. Route order matters: `/my` is registered before
 * `/:courseId` so "my" is never mistaken for a course id.
 * Public reads (catalog + published detail) use optional authentication —
 * anonymous users see published courses, owners/admins see their drafts.
 */

courseRoutes.post(
  '/',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateBody(createCourseSchema),
  asyncHandler(createCourse),
);

courseRoutes.get('/', validateQuery(courseListQuerySchema), asyncHandler(listCourses));

courseRoutes.get(
  '/my',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateQuery(instructorCourseListQuerySchema),
  asyncHandler(listMyCourses),
);

courseRoutes.get('/:courseId', asyncHandler(optionalAuthenticate), asyncHandler(getCourse));

courseRoutes.patch(
  '/:courseId',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateBody(updateCourseSchema),
  asyncHandler(updateCourse),
);

courseRoutes.delete(
  '/:courseId',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(deleteCourse),
);

courseRoutes.post(
  '/:courseId/submit',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(submitCourse),
);

courseRoutes.post(
  '/:courseId/approve',
  asyncHandler(authenticate),
  requireRole('admin'),
  asyncHandler(approveCourse),
);

courseRoutes.post(
  '/:courseId/reject',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateBody(rejectCourseSchema),
  asyncHandler(rejectCourse),
);

courseRoutes.post(
  '/:courseId/publish',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(publishCourse),
);

courseRoutes.post(
  '/:courseId/unpublish',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(unpublishCourse),
);

courseRoutes.post(
  '/:courseId/archive',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(archiveCourse),
);

/** Admin course list — mounted under /api/v1/admin/courses in app.ts. */
export const adminCourseRoutes = Router();

adminCourseRoutes.get(
  '/',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateQuery(adminCourseListQuerySchema),
  asyncHandler(listAdminCourseList),
);
