import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { validateQuery } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  getInstructorCourseAnalytics,
  getInstructorOverview,
  getOverview,
  getTrends,
} from './analytics.controller';
import { trendsQuerySchema } from './analytics.validators';

/** Admin analytics, mounted under /api/v1/admin/analytics. */
export const adminAnalyticsRoutes = Router();

adminAnalyticsRoutes.get(
  '/overview',
  asyncHandler(authenticate),
  requireRole('admin'),
  asyncHandler(getOverview),
);

adminAnalyticsRoutes.get(
  '/trends',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateQuery(trendsQuerySchema),
  asyncHandler(getTrends),
);

/** Instructor analytics, mounted under /api/v1/instructor/analytics. */
export const instructorAnalyticsRoutes = Router();

instructorAnalyticsRoutes.get(
  '/overview',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(getInstructorOverview),
);

instructorAnalyticsRoutes.get(
  '/courses/:courseId',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(getInstructorCourseAnalytics),
);
