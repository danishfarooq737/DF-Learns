import { apiRequest } from '@/lib/api-client';
import type {
  AdminOverview,
  BestSellersResponse,
  EnrollmentTrendsResponse,
  InstructorCourseDetailAnalytics,
  InstructorOverview,
  StuckLessonsResponse,
  TrendsResponse,
} from '@/types/api';

/** GET /api/v1/admin/analytics/overview — platform totals from real DB aggregations (admin only). */
export async function getAdminOverview(): Promise<AdminOverview> {
  return apiRequest<AdminOverview>('/admin/analytics/overview');
}

/** GET /api/v1/admin/analytics/trends — per-day counts, zero-filled (admin only). */
export async function getAdminTrends(days = 30): Promise<TrendsResponse> {
  return apiRequest<TrendsResponse>(`/admin/analytics/trends?days=${days}`);
}

/** GET /api/v1/instructor/analytics/overview — the instructor's own courses only. */
export async function getInstructorOverview(): Promise<InstructorOverview> {
  return apiRequest<InstructorOverview>('/instructor/analytics/overview');
}

/** GET /api/v1/instructor/analytics/courses/:courseId — lesson + question detail for one own course. */
export async function getInstructorCourseAnalytics(
  courseId: string,
): Promise<InstructorCourseDetailAnalytics> {
  return apiRequest<InstructorCourseDetailAnalytics>(
    `/instructor/analytics/courses/${courseId}`,
  );
}

/** GET /api/v1/admin/analytics/best-sellers — courses ranked by enrollments (admin only). */
export async function getAdminBestSellers(limit = 5): Promise<BestSellersResponse> {
  return apiRequest<BestSellersResponse>(`/admin/analytics/best-sellers?limit=${limit}`);
}

/** GET /api/v1/instructor/analytics/best-sellers — the instructor's own courses ranked. */
export async function getInstructorBestSellers(limit = 5): Promise<BestSellersResponse> {
  return apiRequest<BestSellersResponse>(
    `/instructor/analytics/best-sellers?limit=${limit}`,
  );
}

/** GET /api/v1/admin/analytics/enrollment-trends — per-day enrollments over a date range. */
export async function getEnrollmentTrends(
  startDate: string,
  endDate: string,
): Promise<EnrollmentTrendsResponse> {
  return apiRequest<EnrollmentTrendsResponse>(
    `/admin/analytics/enrollment-trends?startDate=${startDate}&endDate=${endDate}`,
  );
}

/** GET .../analytics/courses/:courseId/stuck-lessons — lowest lesson completion first. */
export async function getStuckLessons(
  courseId: string,
  scope: 'admin' | 'instructor' = 'admin',
): Promise<StuckLessonsResponse> {
  const base = scope === 'admin' ? '/admin/analytics' : '/instructor/analytics';
  return apiRequest<StuckLessonsResponse>(`${base}/courses/${courseId}/stuck-lessons`);
}
