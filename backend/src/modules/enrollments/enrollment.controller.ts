import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { requireAuthenticatedUserId } from '../../utils/requestUser';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import {
  enrollInCourse as enrollInCourseService,
  getCourseProgress as getCourseProgressService,
  getEnrollmentStatus as getEnrollmentStatusService,
  getLessonContent as getLessonContentService,
  listCourseEnrollments as listCourseEnrollmentsService,
  listMyEnrollments as listMyEnrollmentsService,
  updateLessonProgress as updateLessonProgressService,
  withdrawFromCourse as withdrawFromCourseService,
  type EnrollmentViewer,
} from './enrollment.service';
import type {
  CourseEnrollmentListQuery,
  MyEnrollmentListQuery,
  ProgressUpdateInput,
} from './enrollment.validators';

/** Reads the validated query from the request (set by validateQuery). */
function validatedQuery<T>(request: Request): T {
  return request.validatedQuery as T;
}

/** The viewer for visibility checks: the authenticated user, or anonymous. */
function viewerFrom(request: Request): EnrollmentViewer {
  const user = request.user as AuthenticatedUser | undefined;
  return user === undefined ? undefined : { id: user.id, role: user.role };
}

/** POST /api/v1/courses/:courseId/enroll — free published courses only. */
export async function enrollInCourse(request: Request, response: Response): Promise<void> {
  const studentId = requireAuthenticatedUserId(request);
  const courseId = request.params.courseId as string;
  const enrollment = await enrollInCourseService(studentId, courseId);
  sendSuccess(response, 201, { enrollment }, 'Enrolled in course');
}

/** POST /api/v1/courses/:courseId/withdraw — the student's own enrollment. */
export async function withdrawFromCourse(request: Request, response: Response): Promise<void> {
  const studentId = requireAuthenticatedUserId(request);
  const courseId = request.params.courseId as string;
  const enrollment = await withdrawFromCourseService(studentId, courseId);
  sendSuccess(response, 200, { enrollment }, 'Withdrawn from course');
}

/** GET /api/v1/enrollments/my — the student's own enrollments. */
export async function listMyEnrollments(request: Request, response: Response): Promise<void> {
  const studentId = requireAuthenticatedUserId(request);
  const query = validatedQuery<MyEnrollmentListQuery>(request);
  const result = await listMyEnrollmentsService(studentId, query);
  sendSuccess(response, 200, result, 'Enrollments retrieved');
}

/** GET /api/v1/courses/:courseId/enrollment — the student's status for one course. */
export async function getEnrollmentStatus(request: Request, response: Response): Promise<void> {
  const studentId = requireAuthenticatedUserId(request);
  const courseId = request.params.courseId as string;
  const status = await getEnrollmentStatusService(studentId, courseId);
  sendSuccess(response, 200, status, 'Enrollment status retrieved');
}

/** GET /api/v1/courses/:courseId/enrollments — the roster (owner instructor / admin). */
export async function listCourseEnrollments(
  request: Request,
  response: Response,
): Promise<void> {
  const courseId = request.params.courseId as string;
  const query = validatedQuery<CourseEnrollmentListQuery>(request);
  const result = await listCourseEnrollmentsService(courseId, viewerFrom(request), query);
  sendSuccess(response, 200, result, 'Course enrollments retrieved');
}

/** GET /api/v1/courses/:courseId/lessons/:lessonId/content — gated lesson content. */
export async function getLessonContent(request: Request, response: Response): Promise<void> {
  const courseId = request.params.courseId as string;
  const lessonId = request.params.lessonId as string;
  const lesson = await getLessonContentService(courseId, lessonId, viewerFrom(request));
  sendSuccess(response, 200, { lesson }, 'Lesson content retrieved');
}

/** POST /api/v1/courses/:courseId/lessons/:lessonId/progress — student progress. */
export async function updateLessonProgress(
  request: Request,
  response: Response,
): Promise<void> {
  const studentId = requireAuthenticatedUserId(request);
  const courseId = request.params.courseId as string;
  const lessonId = request.params.lessonId as string;
  const input = request.body as ProgressUpdateInput;
  const progress = await updateLessonProgressService(courseId, lessonId, studentId, input);
  sendSuccess(response, 200, progress, 'Progress updated');
}

/** GET /api/v1/courses/:courseId/progress — the student's course progress. */
export async function getCourseProgress(request: Request, response: Response): Promise<void> {
  const studentId = requireAuthenticatedUserId(request);
  const courseId = request.params.courseId as string;
  const progress = await getCourseProgressService(courseId, studentId);
  sendSuccess(response, 200, progress, 'Course progress retrieved');
}
