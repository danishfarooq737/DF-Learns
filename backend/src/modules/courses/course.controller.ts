import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { requireAuthenticatedUserId } from '../../utils/requestUser';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import {
  createCourse as createCourseService,
  deleteCourse as deleteCourseService,
  getCourse as getCourseService,
  listAdminCourses,
  listInstructorCourses,
  listPublicCourses,
  transitionCourse,
  updateCourse as updateCourseService,
  type CourseViewer,
} from './course.service';
import type { CourseStatus } from './course.model';
import type {
  AdminCourseListQuery,
  CourseListQuery,
  CreateCourseInput,
  InstructorCourseListQuery,
  RejectCourseInput,
  UpdateCourseInput,
} from './course.validators';

/** Reads the validated query from the request (set by validateQuery). */
function validatedQuery<T>(request: Request): T {
  return request.validatedQuery as T;
}

/** The viewer for visibility checks: the authenticated user, or anonymous. */
function viewerFrom(request: Request): CourseViewer {
  const user = request.user as AuthenticatedUser | undefined;
  return user === undefined ? undefined : { id: user.id, role: user.role };
}

/** POST /api/v1/courses — creates a draft course for the authenticated instructor. */
export async function createCourse(request: Request, response: Response): Promise<void> {
  const instructorId = requireAuthenticatedUserId(request);
  const input = request.body as CreateCourseInput;
  const course = await createCourseService(instructorId, input);
  sendSuccess(response, 201, { course }, 'Course created');
}

/** GET /api/v1/courses — the public catalog (published courses only). */
export async function listCourses(request: Request, response: Response): Promise<void> {
  const query = validatedQuery<CourseListQuery>(request);
  const result = await listPublicCourses(query);
  sendSuccess(response, 200, result, 'Courses retrieved');
}

/** GET /api/v1/courses/my — the authenticated instructor's own courses. */
export async function listMyCourses(request: Request, response: Response): Promise<void> {
  const instructorId = requireAuthenticatedUserId(request);
  const query = validatedQuery<InstructorCourseListQuery>(request);
  const result = await listInstructorCourses(instructorId, query);
  sendSuccess(response, 200, result, 'Your courses retrieved');
}

/** GET /api/v1/courses/:courseId — public detail, or owner/admin detail. */
export async function getCourse(request: Request, response: Response): Promise<void> {
  const courseId = request.params.courseId as string;
  const course = await getCourseService(courseId, viewerFrom(request));
  sendSuccess(response, 200, { course }, 'Course retrieved');
}

/** PATCH /api/v1/courses/:courseId — owner instructor or admin. */
export async function updateCourse(request: Request, response: Response): Promise<void> {
  const courseId = request.params.courseId as string;
  const input = request.body as UpdateCourseInput;
  const course = await updateCourseService(courseId, viewerFrom(request), input);
  sendSuccess(response, 200, { course }, 'Course updated');
}

/** DELETE /api/v1/courses/:courseId — owner instructor or admin. */
export async function deleteCourse(request: Request, response: Response): Promise<void> {
  const courseId = request.params.courseId as string;
  const result = await deleteCourseService(courseId, viewerFrom(request));
  sendSuccess(response, 200, result, 'Course deleted');
}

function transitionHandler(targetStatus: CourseStatus, message: string) {
  return async (request: Request, response: Response): Promise<void> => {
    const courseId = request.params.courseId as string;
    const input = request.body as RejectCourseInput | undefined;
    const course = await transitionCourse(
      courseId,
      viewerFrom(request),
      targetStatus,
      input?.reason,
    );
    sendSuccess(response, 200, { course }, message);
  };
}

/** POST /api/v1/courses/:courseId/submit — draft → submitted. */
export const submitCourse = transitionHandler('submitted', 'Course submitted for review');

/** POST /api/v1/courses/:courseId/approve — submitted → approved (admin). */
export const approveCourse = transitionHandler('approved', 'Course approved');

/** POST /api/v1/courses/:courseId/reject — submitted → draft (admin, with reason). */
export const rejectCourse = transitionHandler('draft', 'Course rejected');

/** POST /api/v1/courses/:courseId/publish — approved → published. */
export const publishCourse = transitionHandler('published', 'Course published');

/** POST /api/v1/courses/:courseId/unpublish — published → draft. */
export const unpublishCourse = transitionHandler('draft', 'Course unpublished');

/** POST /api/v1/courses/:courseId/archive — any non-archived state → archived. */
export const archiveCourse = transitionHandler('archived', 'Course archived');

/** GET /api/v1/admin/courses — every course, including pending approvals. */
export async function listAdminCourseList(
  request: Request,
  response: Response,
): Promise<void> {
  const query = validatedQuery<AdminCourseListQuery>(request);
  const result = await listAdminCourses(query);
  sendSuccess(response, 200, result, 'Courses retrieved');
}
