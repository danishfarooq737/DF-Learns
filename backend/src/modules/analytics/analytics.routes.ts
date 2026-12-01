import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { validateQuery } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  getBestSellers,
  getEnrollmentTrends,
  getInstructorBestSellers,
  getInstructorCourseAnalytics,
  getInstructorOverview,
  getOverview,
  getStuckLessons,
  getTrends,
} from './analytics.controller';
import {
  bestSellersQuerySchema,
  enrollmentTrendsQuerySchema,
  stuckLessonsQuerySchema,
  trendsQuerySchema,
} from './analytics.validators';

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

adminAnalyticsRoutes.get(
  '/best-sellers',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateQuery(bestSellersQuerySchema),
  asyncHandler(getBestSellers),
);

adminAnalyticsRoutes.get(
  '/enrollment-trends',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateQuery(enrollmentTrendsQuerySchema),
  asyncHandler(getEnrollmentTrends),
);

adminAnalyticsRoutes.get(
  '/courses/:courseId/stuck-lessons',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateQuery(stuckLessonsQuerySchema),
  asyncHandler(getStuckLessons),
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

instructorAnalyticsRoutes.get(
  '/best-sellers',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateQuery(bestSellersQuerySchema),
  asyncHandler(getInstructorBestSellers),
);

instructorAnalyticsRoutes.get(
  '/courses/:courseId/stuck-lessons',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateQuery(stuckLessonsQuerySchema),
  asyncHandler(getStuckLessons),
);
