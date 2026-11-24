import { apiRequest } from '@/lib/api-client';
import type {
  AdminCourseListResponse,
  Category,
  Course,
  CourseDifficulty,
  CourseListResponse,
  CourseSort,
  CourseStatus,
  CurriculumResponse,
  CurriculumSection,
  Lesson,
} from '@/types/api';

export interface CourseListParams {
  q?: string;
  category?: string;
  difficulty?: CourseDifficulty;
  price?: 'free' | 'paid';
  sort?: CourseSort;
  page?: number;
  limit?: number;
}

export interface MyCourseListParams {
  status?: CourseStatus;
  page?: number;
  limit?: number;
}

export interface AdminCourseListParams {
  q?: string;
  status?: CourseStatus;
  page?: number;
  limit?: number;
}

export interface CreateCourseInput {
  title: string;
  description: string;
  thumbnailUrl?: string;
  categoryId: string;
  difficulty: CourseDifficulty;
  language: string;
  learningObjectives: string[];
  prerequisites: string[];
  tags: string[];
  price: number;
}

export interface UpdateCourseInput {
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  categoryId?: string;
  difficulty?: CourseDifficulty;
  language?: string;
  learningObjectives?: string[];
  prerequisites?: string[];
  tags?: string[];
  price?: number;
}

export interface CreateSectionInput {
  title: string;
}

export interface CreateLessonInput {
  title: string;
  description?: string;
  type: Lesson['type'];
  content: string;
  durationSeconds: number;
}

export interface UpdateLessonInput {
  title?: string;
  description?: string;
  type?: Lesson['type'];
  content?: string;
  durationSeconds?: number;
}

export interface CreateCategoryInput {
  name: string;
  description?: string;
}

export interface UpdateCategoryInput {
  name?: string;
  description?: string;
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

/** GET /api/v1/courses — the public catalog (published courses only). */
export async function listPublicCourses(params: CourseListParams): Promise<CourseListResponse> {
  return apiRequest<CourseListResponse>(`/courses${buildQueryString(params)}`);
}

/** GET /api/v1/categories — the public category list. */
export async function listCategories(): Promise<{ categories: Category[] }> {
  return apiRequest<{ categories: Category[] }>('/categories');
}

/** GET /api/v1/courses/:courseId — public detail for published, owner/admin otherwise. */
export async function getCourse(courseId: string): Promise<{ course: Course }> {
  return apiRequest<{ course: Course }>(`/courses/${courseId}`);
}

/** GET /api/v1/courses/:courseId/curriculum — public preview or full detail. */
export async function getCourseCurriculum(courseId: string): Promise<CurriculumResponse> {
  return apiRequest<CurriculumResponse>(`/courses/${courseId}/curriculum`);
}

/** POST /api/v1/courses — creates a draft course for the authenticated instructor. */
export async function createCourse(input: CreateCourseInput): Promise<{ course: Course }> {
  return apiRequest<{ course: Course }>('/courses', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** PATCH /api/v1/courses/:courseId — owner instructor or admin. */
export async function updateCourse(
  courseId: string,
  input: UpdateCourseInput,
): Promise<{ course: Course }> {
  return apiRequest<{ course: Course }>(`/courses/${courseId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/** DELETE /api/v1/courses/:courseId — owner/admin; 409 when enrollments exist. */
export async function deleteCourse(courseId: string): Promise<{ deleted: boolean }> {
  return apiRequest<{ deleted: boolean }>(`/courses/${courseId}`, { method: 'DELETE' });
}

/** POST /api/v1/courses/:courseId/submit|approve|reject|publish|unpublish|archive. */
export async function transitionCourse(
  courseId: string,
  action: 'submit' | 'approve' | 'reject' | 'publish' | 'unpublish' | 'archive',
  reason?: string,
): Promise<{ course: Course }> {
  return apiRequest<{ course: Course }>(`/courses/${courseId}/${action}`, {
    method: 'POST',
    body: JSON.stringify(reason === undefined ? {} : { reason }),
  });
}

/** GET /api/v1/courses/my — the authenticated instructor's own courses. */
export async function listMyCourses(params: MyCourseListParams): Promise<CourseListResponse> {
  return apiRequest<CourseListResponse>(`/courses/my${buildQueryString(params)}`);
}

/** POST /api/v1/courses/:courseId/sections — appends a section at the end. */
export async function createSection(
  courseId: string,
  input: CreateSectionInput,
): Promise<{ section: CurriculumSection }> {
  return apiRequest<{ section: CurriculumSection }>(`/courses/${courseId}/sections`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** PATCH /api/v1/sections/:sectionId — renames a section. */
export async function updateSection(
  sectionId: string,
  input: CreateSectionInput,
): Promise<{ section: CurriculumSection }> {
  return apiRequest<{ section: CurriculumSection }>(`/sections/${sectionId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/** DELETE /api/v1/sections/:sectionId — deletes a section and its lessons. */
export async function deleteSection(sectionId: string): Promise<{ deleted: boolean }> {
  return apiRequest<{ deleted: boolean }>(`/sections/${sectionId}`, { method: 'DELETE' });
}

/** POST /api/v1/courses/:courseId/sections/reorder — persists a new section order. */
export async function reorderSections(
  courseId: string,
  sectionIds: string[],
): Promise<{ sections: CurriculumSection[] }> {
  return apiRequest<{ sections: CurriculumSection[] }>(`/courses/${courseId}/sections/reorder`, {
    method: 'POST',
    body: JSON.stringify({ sectionIds }),
  });
}

/** POST /api/v1/sections/:sectionId/lessons — appends a lesson at the end. */
export async function createLesson(
  sectionId: string,
  input: CreateLessonInput,
): Promise<{ lesson: Lesson }> {
  return apiRequest<{ lesson: Lesson }>(`/sections/${sectionId}/lessons`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** PATCH /api/v1/lessons/:lessonId — edits a lesson (content re-validated). */
export async function updateLesson(
  lessonId: string,
  input: UpdateLessonInput,
): Promise<{ lesson: Lesson }> {
  return apiRequest<{ lesson: Lesson }>(`/lessons/${lessonId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/** DELETE /api/v1/lessons/:lessonId. */
export async function deleteLesson(lessonId: string): Promise<{ deleted: boolean }> {
  return apiRequest<{ deleted: boolean }>(`/lessons/${lessonId}`, { method: 'DELETE' });
}

/** POST /api/v1/sections/:sectionId/lessons/reorder — persists a new lesson order. */
export async function reorderLessons(
  sectionId: string,
  lessonIds: string[],
): Promise<{ lessons: Lesson[] }> {
  return apiRequest<{ lessons: Lesson[] }>(`/sections/${sectionId}/lessons/reorder`, {
    method: 'POST',
    body: JSON.stringify({ lessonIds }),
  });
}

/** GET /api/v1/admin/courses — every course, including pending approvals. */
export async function listAdminCourses(
  params: AdminCourseListParams,
): Promise<AdminCourseListResponse> {
  return apiRequest<AdminCourseListResponse>(`/admin/courses${buildQueryString(params)}`);
}

/** GET /api/v1/admin/categories — the full category list for admins. */
export async function listAdminCategories(): Promise<{ categories: Category[] }> {
  return apiRequest<{ categories: Category[] }>('/admin/categories');
}

/** POST /api/v1/admin/categories — creates a category (admin only). */
export async function createCategory(input: CreateCategoryInput): Promise<{ category: Category }> {
  return apiRequest<{ category: Category }>('/admin/categories', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** PATCH /api/v1/admin/categories/:categoryId — renames a category (admin only). */
export async function updateCategory(
  categoryId: string,
  input: UpdateCategoryInput,
): Promise<{ category: Category }> {
  return apiRequest<{ category: Category }>(`/admin/categories/${categoryId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/** DELETE /api/v1/admin/categories/:categoryId — 409 when courses use it. */
export async function deleteCategory(categoryId: string): Promise<{ deleted: boolean }> {
  return apiRequest<{ deleted: boolean }>(`/admin/categories/${categoryId}`, {
    method: 'DELETE',
  });
}
