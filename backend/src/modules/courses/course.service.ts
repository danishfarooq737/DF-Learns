import mongoose from 'mongoose';
import { generateUniqueSlug, slugifyTitle } from '../../utils/slug';
import { assertObjectId } from '../../utils/ids';
import {
  badRequestError,
  conflictError,
  forbiddenError,
  notFoundError,
} from '../../utils/appError';
import {
  buildPaginationMeta,
  buildPaginationParams,
  type PaginationMeta,
} from '../../utils/pagination';
import { withTransaction } from '../../utils/transaction';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import { recordAuditLog } from '../audit/auditLog.service';
import { notifyUser } from '../notifications/notification.service';
import { findCategoryById, findCategoryBySlug } from '../categories/category.repository';
import { deleteLessonsForCourse } from '../curriculum/lesson.repository';
import { deleteSectionsForCourse } from '../curriculum/section.repository';
import { deleteQuizzesForCourse } from '../quizzes/quiz.service';
import {
  computeCourseEngagementForMany,
  computeCourseStats,
  computeCourseStatsForMany,
  countEnrollmentsForCourse,
  createCourse as createCourseRecord,
  deleteCourseById,
  findCourseById,
  findCourseBySlug,
  findLeanCourseById,
  listCourses,
  saveCourse,
  type CourseListSort,
} from './course.repository';
import {
  isAllowedCourseTransition,
  toAdminCourseView,
  toCourseView,
  type AdminCourseView,
  type CourseDocument,
  type CourseStatus,
  type CourseView,
  type LeanPopulatedCourse,
} from './course.model';
import type {
  AdminCourseListQuery,
  CreateCourseInput,
  CourseListQuery,
  InstructorCourseListQuery,
  UpdateCourseInput,
} from './course.validators';

/** A viewer: the authenticated user, or undefined for anonymous requests. */
export type CourseViewer = Pick<AuthenticatedUser, 'id' | 'role'> | undefined;

export interface CourseListView {
  courses: CourseView[];
  pagination: PaginationMeta;
}

export interface AdminCourseListView {
  courses: AdminCourseView[];
  pagination: PaginationMeta;
}

/** Loads a course document or 404s. Invalid ids are 404s, never 500s. */
async function loadCourseOrThrow(courseId: string): Promise<CourseDocument> {
  const course = await findCourseById(assertObjectId(courseId, 'Course'));
  if (course === null) {
    throw notFoundError('Course');
  }
  return course;
}

/**
 * Ownership gate: admins may touch any course; an instructor may only
 * touch their own. Students never reach here (routes enforce
 * instructor/admin roles first) — this is defense in depth against IDOR.
 */
function assertCourseOwnership(course: CourseDocument, viewer: CourseViewer): void {
  if (viewer === undefined) {
    throw forbiddenError('You do not have permission to perform this action');
  }
  if (viewer.role === 'admin') {
    return;
  }
  if (course.instructor.toString() !== viewer.id) {
    throw forbiddenError('You do not have permission to perform this action');
  }
}

/** True when the viewer may see a non-published course (owner or admin). */
function canViewUnpublished(course: CourseDocument, viewer: CourseViewer): boolean {
  if (viewer === undefined) {
    return false;
  }
  return viewer.role === 'admin' || course.instructor.toString() === viewer.id;
}

async function buildCourseView(courseId: string): Promise<CourseView> {
  const leanCourse = await findLeanCourseById(courseId);
  if (leanCourse === null) {
    throw notFoundError('Course');
  }
  const stats = await computeCourseStats(courseId);
  return toCourseView(leanCourse, stats);
}

async function buildCourseListViews(
  leanCourses: LeanPopulatedCourse[],
): Promise<CourseView[]> {
  const courseIds = leanCourses.map((course) => course._id.toString());
  const statsByCourseId = await computeCourseStatsForMany(courseIds);
  return leanCourses.map((leanCourse) => {
    const stats = statsByCourseId.get(leanCourse._id.toString()) ?? {
      lessonCount: 0,
      sectionCount: 0,
      totalDurationSeconds: 0,
    };
    return toCourseView(leanCourse, stats);
  });
}

/** POST /courses — instructors create their own courses (always drafts). */
export async function createCourse(
  instructorId: string,
  input: CreateCourseInput,
): Promise<CourseView> {
  const category = await findCategoryById(input.categoryId);
  if (category === null) {
    throw notFoundError('Category');
  }
  const uniqueSlug = await generateUniqueSlug(slugifyTitle(input.title), async (candidate) => {
    const existingCourse = await findCourseBySlug(candidate);
    return existingCourse !== null;
  });
  const course = await createCourseRecord({
    title: input.title,
    slug: uniqueSlug,
    description: input.description,
    thumbnailUrl: input.thumbnailUrl,
    category: new mongoose.Types.ObjectId(input.categoryId),
    instructor: new mongoose.Types.ObjectId(instructorId),
    difficulty: input.difficulty,
    language: input.language,
    learningObjectives: input.learningObjectives,
    prerequisites: input.prerequisites,
    tags: input.tags,
    price: input.price,
  });
  return buildCourseView(course.id as string);
}

/**
 * GET /courses/:courseId — published courses are public; anything else is
 * visible only to the owner instructor or an admin. Strangers get a 404
 * (not a 403) so the existence of drafts is never leaked.
 */
export async function getCourse(courseId: string, viewer: CourseViewer): Promise<CourseView> {
  const course = await loadCourseOrThrow(courseId);
  if (course.status !== 'published' && !canViewUnpublished(course, viewer)) {
    throw notFoundError('Course');
  }
  return buildCourseView(course.id as string);
}

/** GET /courses — the public catalog: published courses only. */
export async function listPublicCourses(query: CourseListQuery): Promise<CourseListView> {
  let categoryId: string | undefined;
  if (query.category !== undefined) {
    const category = await findCategoryBySlug(query.category);
    if (category === null) {
      const pagination = buildPaginationParams(query.page, query.limit);
      return {
        courses: [],
        pagination: buildPaginationMeta(0, pagination),
      };
    }
    categoryId = category.id as string;
  }
  const pagination = buildPaginationParams(query.page, query.limit);
  const result = await listCourses({
    filters: {
      status: 'published',
      searchText: query.q,
      categoryId,
      difficulty: query.difficulty,
      priceFilter: query.price,
    },
    sort: query.sort as CourseListSort,
    skip: pagination.skip,
    limit: pagination.limit,
  });
  return {
    courses: await buildCourseListViews(result.courses),
    pagination: buildPaginationMeta(result.totalItems, pagination),
  };
}

/** GET /courses/my — the authenticated instructor's own courses, any status. */
export async function listInstructorCourses(
  instructorId: string,
  query: InstructorCourseListQuery,
): Promise<CourseListView> {
  const pagination = buildPaginationParams(query.page, query.limit);
  const result = await listCourses({
    filters: { instructorId, status: query.status },
    sort: 'newest',
    skip: pagination.skip,
    limit: pagination.limit,
  });
  return {
    courses: await buildCourseListViews(result.courses),
    pagination: buildPaginationMeta(result.totalItems, pagination),
  };
}

/** GET /admin/courses — every course, including pending approvals, with engagement stats. */
export async function listAdminCourses(
  query: AdminCourseListQuery,
): Promise<AdminCourseListView> {
  const pagination = buildPaginationParams(query.page, query.limit);
  const result = await listCourses({
    filters: { searchText: query.q, status: query.status },
    sort: 'newest',
    skip: pagination.skip,
    limit: pagination.limit,
  });
  const courseIds = result.courses.map((course) => course._id.toString());
  const [statsByCourseId, engagementByCourseId] = await Promise.all([
    computeCourseStatsForMany(courseIds),
    computeCourseEngagementForMany(courseIds),
  ]);
  const courses = result.courses.map((leanCourse) => {
    const courseId = leanCourse._id.toString();
    const stats = statsByCourseId.get(courseId) ?? {
      lessonCount: 0,
      sectionCount: 0,
      totalDurationSeconds: 0,
    };
    const engagement = engagementByCourseId.get(courseId) ?? {
      enrollmentCount: 0,
      completedCount: 0,
      completionRate: null,
      averageQuizScore: null,
      quizAttempts: 0,
    };
    return toAdminCourseView(leanCourse, stats, engagement);
  });
  return { courses, pagination: buildPaginationMeta(result.totalItems, pagination) };
}

/**
 * PATCH /courses/:courseId — owner instructor or admin. Status and
 * instructor are never changed here (workflow endpoints own the status).
 * The slug regenerates only while the course is still a draft; once a
 * course leaves draft its public URL is frozen.
 */
export async function updateCourse(
  courseId: string,
  viewer: CourseViewer,
  input: UpdateCourseInput,
): Promise<CourseView> {
  const course = await loadCourseOrThrow(courseId);
  assertCourseOwnership(course, viewer);
  if (input.categoryId !== undefined) {
    const category = await findCategoryById(input.categoryId);
    if (category === null) {
      throw notFoundError('Category');
    }
    course.category = new mongoose.Types.ObjectId(input.categoryId);
  }
  if (input.title !== undefined && input.title !== course.title) {
    course.title = input.title;
    if (course.status === 'draft') {
      course.slug = await generateUniqueSlug(slugifyTitle(input.title), async (candidate) => {
        const existingCourse = await findCourseBySlug(candidate);
        return existingCourse !== null && existingCourse.id !== course.id;
      });
    }
  }
  if (input.description !== undefined) {
    course.description = input.description;
  }
  if (input.thumbnailUrl !== undefined) {
    course.thumbnailUrl = input.thumbnailUrl;
  }
  if (input.difficulty !== undefined) {
    course.difficulty = input.difficulty;
  }
  if (input.language !== undefined) {
    course.language = input.language;
  }
  if (input.learningObjectives !== undefined) {
    course.learningObjectives = input.learningObjectives;
  }
  if (input.prerequisites !== undefined) {
    course.prerequisites = input.prerequisites;
  }
  if (input.tags !== undefined) {
    course.tags = input.tags;
  }
  if (input.price !== undefined) {
    course.price = input.price;
  }
  await saveCourse(course);
  return buildCourseView(course.id as string);
}

/**
 * DELETE /courses/:courseId — owner instructor or admin. Refused with
 * 409 while students are enrolled (archiving is the safe path). A
 * deletable course loses its sections and lessons in one transaction.
 */
export async function deleteCourse(
  courseId: string,
  viewer: CourseViewer,
): Promise<{ deleted: boolean }> {
  const course = await loadCourseOrThrow(courseId);
  assertCourseOwnership(course, viewer);
  const enrollmentCount = await countEnrollmentsForCourse(course.id as string);
  if (enrollmentCount > 0) {
    throw conflictError(
      'This course cannot be deleted because students are enrolled in it. Archive it instead.',
    );
  }
  await withTransaction(async (session) => {
    await deleteQuizzesForCourse(course.id as string, session);
    await deleteLessonsForCourse(course.id as string, session);
    await deleteSectionsForCourse(course.id as string, session);
    await deleteCourseById(course.id as string, session);
  });
  return { deleted: true };
}

/**
 * The workflow transitions. Role rules (enforced here as well as in the
 * routes): approve/reject are admin-only; submit/publish/unpublish/archive
 * are the owner instructor or an admin. Invalid transitions are 400s.
 */
export async function transitionCourse(
  courseId: string,
  viewer: CourseViewer,
  targetStatus: CourseStatus,
  rejectionReason?: string,
): Promise<CourseView> {
  const course = await loadCourseOrThrow(courseId);
  if (viewer === undefined) {
    throw forbiddenError('You do not have permission to perform this action');
  }
  if (targetStatus === 'approved' || (course.status === 'submitted' && targetStatus === 'draft')) {
    // approve + reject are admin-only decisions.
    if (viewer.role !== 'admin') {
      throw forbiddenError('Only an administrator can approve or reject a course');
    }
  } else {
    assertCourseOwnership(course, viewer);
  }
  if (!isAllowedCourseTransition(course.status, targetStatus)) {
    throw badRequestError(
      `Cannot move a course from ${course.status} to ${targetStatus}`,
    );
  }
  if (targetStatus === 'draft' && course.status === 'submitted') {
    // Rejection: a reason is required so the instructor can act on it.
    if (rejectionReason === undefined || rejectionReason.trim() === '') {
      throw badRequestError('A rejection reason is required');
    }
    course.rejectionReason = rejectionReason;
    course.rejectedAt = new Date();
  } else {
    course.rejectionReason = undefined;
    course.rejectedAt = undefined;
  }
  const previousStatus = course.status;
  course.status = targetStatus;
  await saveCourse(course);
  await notifyAboutWorkflowTransition(course, previousStatus, targetStatus, rejectionReason);
  await recordWorkflowAudit(course, viewer, previousStatus, targetStatus, rejectionReason);
  return buildCourseView(course.id as string);
}

/**
 * Records an audit entry for an admin workflow decision: approval or
 * rejection. Submit/publish/unpublish/archive are the instructor's own
 * actions (or admin housekeeping) and are not audited — the audit trail
 * covers admin decisions only.
 */
async function recordWorkflowAudit(
  course: CourseDocument,
  viewer: CourseViewer,
  previousStatus: CourseStatus,
  targetStatus: CourseStatus,
  rejectionReason?: string,
): Promise<void> {
  if (viewer === undefined || viewer.role !== 'admin') {
    return;
  }
  if (targetStatus === 'approved') {
    await recordAuditLog({
      actorId: viewer.id,
      action: 'course.approved',
      targetType: 'course',
      targetId: course.id as string,
      details: { previousStatus, newStatus: targetStatus },
    });
    return;
  }
  if (targetStatus === 'draft' && previousStatus === 'submitted') {
    await recordAuditLog({
      actorId: viewer.id,
      action: 'course.rejected',
      targetType: 'course',
      targetId: course.id as string,
      details: { previousStatus, newStatus: targetStatus, rejectionReason },
    });
  }
}

/**
 * Notifies the course instructor about a workflow decision: approval,
 * rejection (with the reason), or publication. Unpublishing and
 * archiving do not notify — they are the instructor's own actions or a
 * terminal state with no action to take.
 */
async function notifyAboutWorkflowTransition(
  course: CourseDocument,
  previousStatus: CourseStatus,
  targetStatus: CourseStatus,
  rejectionReason?: string,
): Promise<void> {
  const instructorId = course.instructor.toString();
  const courseId = course.id as string;
  if (targetStatus === 'approved') {
    await notifyUser({
      userId: instructorId,
      type: 'course_approved',
      title: `Course approved — ${course.title}`,
      message: `Your course "${course.title}" was approved and is ready to publish.`,
      courseId,
    });
    return;
  }
  if (targetStatus === 'published') {
    await notifyUser({
      userId: instructorId,
      type: 'course_published',
      title: `Course published — ${course.title}`,
      message: `Your course "${course.title}" is now published and visible in the catalog.`,
      courseId,
    });
    return;
  }
  if (targetStatus === 'draft' && previousStatus === 'submitted') {
    await notifyUser({
      userId: instructorId,
      type: 'course_rejected',
      title: `Course returned — ${course.title}`,
      message: `Your course "${course.title}" was returned for changes: ${rejectionReason ?? ''}`,
      courseId,
    });
  }
}
