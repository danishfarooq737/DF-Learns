import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import {
  getAdminOverview,
  getAdminTrends,
  getBestSellingCourses as getBestSellingCoursesService,
  getEnrollmentTrends as getEnrollmentTrendsService,
  getInstructorCourseAnalytics as getInstructorCourseAnalyticsService,
  getInstructorOverview as getInstructorOverviewService,
  getStuckLessons as getStuckLessonsService,
  type AnalyticsViewer,
} from './analytics.service';
import type {
  BestSellersQuery,
  EnrollmentTrendsQuery,
  StuckLessonsQuery,
  TrendsQuery,
} from './analytics.validators';

/** Reads the validated query from the request (set by validateQuery). */
function validatedQuery<T>(request: Request): T {
  return request.validatedQuery as T;
}

/** The viewer for ownership checks: the authenticated user. */
function viewerFrom(request: Request): AnalyticsViewer {
  const user = request.user as AuthenticatedUser;
  return { id: user.id, role: user.role };
}

/** GET /api/v1/admin/analytics/overview — platform totals (admin only). */
export async function getOverview(_request: Request, response: Response): Promise<void> {
  const overview = await getAdminOverview();
  sendSuccess(response, 200, overview, 'Analytics overview retrieved');
}

/** GET /api/v1/admin/analytics/trends — per-day counts (admin only). */
export async function getTrends(request: Request, response: Response): Promise<void> {
  const query = validatedQuery<TrendsQuery>(request);
  const trends = await getAdminTrends(query.days);
  sendSuccess(response, 200, trends, 'Analytics trends retrieved');
}

/** GET /api/v1/instructor/analytics/overview — the instructor's own courses. */
export async function getInstructorOverview(
  request: Request,
  response: Response,
): Promise<void> {
  const viewer = viewerFrom(request);
  const overview = await getInstructorOverviewService(viewer.id);
  sendSuccess(response, 200, overview, 'Instructor analytics retrieved');
}

/** GET /api/v1/instructor/analytics/courses/:courseId — one course, in depth. */
export async function getInstructorCourseAnalytics(
  request: Request,
  response: Response,
): Promise<void> {
  const courseId = request.params.courseId as string;
  const analytics = await getInstructorCourseAnalyticsService(courseId, viewerFrom(request));
  sendSuccess(response, 200, analytics, 'Course analytics retrieved');
}

/** GET /api/v1/admin/analytics/best-sellers — courses ranked by enrollments. */
export async function getBestSellers(request: Request, response: Response): Promise<void> {
  const query = validatedQuery<BestSellersQuery>(request);
  const bestSellers = await getBestSellingCoursesService(query.limit);
  sendSuccess(response, 200, { bestSellers }, 'Best-selling courses retrieved');
}

/** GET /api/v1/instructor/analytics/best-sellers — the instructor's own courses ranked. */
export async function getInstructorBestSellers(
  request: Request,
  response: Response,
): Promise<void> {
  const query = validatedQuery<BestSellersQuery>(request);
  const viewer = viewerFrom(request);
  const instructorId = viewer.role === 'admin' ? undefined : viewer.id;
  const bestSellers = await getBestSellingCoursesService(query.limit, instructorId);
  sendSuccess(response, 200, { bestSellers }, 'Best-selling courses retrieved');
}

/** GET /api/v1/admin/analytics/enrollment-trends — per-day enrollments over a date range. */
export async function getEnrollmentTrends(
  request: Request,
  response: Response,
): Promise<void> {
  const query = validatedQuery<EnrollmentTrendsQuery>(request);
  const trends = await getEnrollmentTrendsService(query.startDate, query.endDate);
  sendSuccess(response, 200, trends, 'Enrollment trends retrieved');
}

/** GET .../courses/:courseId/stuck-lessons — lowest lesson completion first. */
export async function getStuckLessons(request: Request, response: Response): Promise<void> {
  const courseId = request.params.courseId as string;
  const query = validatedQuery<StuckLessonsQuery>(request);
  const stuckLessons = await getStuckLessonsService(courseId, viewerFrom(request), query.limit);
  sendSuccess(response, 200, stuckLessons, 'Stuck lessons retrieved');
}
