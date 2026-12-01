import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  downloadCoursesReport,
  downloadEnrollmentsReport,
  downloadUsersReport,
} from './report.controller';

/**
 * Admin CSV report routes, mounted under /api/v1/admin/reports.
 * Every route is admin-only and returns a CSV attachment.
 */
export const adminReportRoutes = Router();

adminReportRoutes.get(
  '/users',
  asyncHandler(authenticate),
  requireRole('admin'),
  asyncHandler(downloadUsersReport),
);

adminReportRoutes.get(
  '/enrollments',
  asyncHandler(authenticate),
  requireRole('admin'),
  asyncHandler(downloadEnrollmentsReport),
);

adminReportRoutes.get(
  '/courses',
  asyncHandler(authenticate),
  requireRole('admin'),
  asyncHandler(downloadCoursesReport),
);
