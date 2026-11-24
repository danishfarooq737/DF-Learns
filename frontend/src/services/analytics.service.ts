import { apiRequest } from '@/lib/api-client';
import type {
  AdminOverview,
  InstructorCourseDetailAnalytics,
  InstructorOverview,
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
