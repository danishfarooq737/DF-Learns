import { apiRequest } from '@/lib/api-client';
import type {
  CourseProgressResponse,
  Enrollment,
  EnrollmentListResponse,
  EnrollmentStatus,
  EnrollmentStatusResponse,
  Lesson,
  LessonProgressStatus,
} from '@/types/api';

export interface MyEnrollmentListParams {
  status?: EnrollmentStatus;
  page?: number;
  limit?: number;
}

export interface ProgressUpdateInput {
  status?: LessonProgressStatus;
  lastPositionSeconds?: number;
}

/** Builds a query string, skipping undefined / empty values. */
function buildQueryString(params: object): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string' && value !== '') {
      searchParams.set(key, value);
    } else if (typeof value === 'number') {
      searchParams.set(key, String(value));
    }
  }
  const query = searchParams.toString();
  return query === '' ? '' : `?${query}`;
}

/** POST /api/v1/courses/:courseId/enroll — free published courses only. */
export async function enrollInCourse(courseId: string): Promise<{ enrollment: Enrollment }> {
  return apiRequest<{ enrollment: Enrollment }>(`/courses/${courseId}/enroll`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

/** POST /api/v1/courses/:courseId/withdraw — the student's own enrollment. */
export async function withdrawFromCourse(
  courseId: string,
): Promise<{ enrollment: Enrollment }> {
  return apiRequest<{ enrollment: Enrollment }>(`/courses/${courseId}/withdraw`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

/** GET /api/v1/enrollments/my — the student's own enrollments with progress. */
export async function listMyEnrollments(
  params: MyEnrollmentListParams = {},
): Promise<EnrollmentListResponse> {
  return apiRequest<EnrollmentListResponse>(`/enrollments/my${buildQueryString(params)}`);
}

/** GET /api/v1/courses/:courseId/enrollment — the student's status for one course. */
export async function getCourseEnrollment(
  courseId: string,
): Promise<EnrollmentStatusResponse> {
  return apiRequest<EnrollmentStatusResponse>(`/courses/${courseId}/enrollment`);
}

/** GET /api/v1/courses/:courseId/progress — the student's course progress. */
export async function getCourseProgress(
  courseId: string,
): Promise<CourseProgressResponse> {
  return apiRequest<CourseProgressResponse>(`/courses/${courseId}/progress`);
}

/** GET /api/v1/courses/:courseId/lessons/:lessonId/content — gated lesson content. */
export async function getLessonContent(
  courseId: string,
  lessonId: string,
): Promise<{ lesson: Lesson }> {
  return apiRequest<{ lesson: Lesson }>(`/courses/${courseId}/lessons/${lessonId}/content`);
}

/** POST /api/v1/courses/:courseId/lessons/:lessonId/progress. */
export async function updateLessonProgress(
  courseId: string,
  lessonId: string,
  input: ProgressUpdateInput,
): Promise<CourseProgressResponse> {
  return apiRequest<CourseProgressResponse>(
    `/courses/${courseId}/lessons/${lessonId}/progress`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}
