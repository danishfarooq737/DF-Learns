import mongoose from 'mongoose';
import { logger } from '../../utils/logger';
import {
  badRequestError,
  conflictError,
  forbiddenError,
  notFoundError,
} from '../../utils/appError';
import { assertObjectId } from '../../utils/ids';
import {
  buildPaginationMeta,
  buildPaginationParams,
  type PaginationMeta,
} from '../../utils/pagination';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import { findCourseById } from '../courses/course.repository';
import type { CourseDocument } from '../courses/course.model';
import { findUserById } from '../users/user.repository';
import { issueCertificateForEnrollment } from '../certificates/certificate.service';
import { recordLessonCompleted } from '../gamification/gamification.service';
import { notifyUser } from '../notifications/notification.service';
import { findLessonById, listLessonsForSection } from '../curriculum/lesson.repository';
import { listSectionsForCourse } from '../curriculum/section.repository';
import { toLessonView, type LessonDocument, type LessonView } from '../curriculum/lesson.model';
import {
  countCompletedForEnrollment,
  createProgress,
  findProgressByEnrollmentAndLesson,
  listProgressForEnrollment,
  saveProgress,
} from '../progress/lessonProgress.repository';
import type { LessonProgressDocument } from '../progress/lessonProgress.model';
import {
  calculateProgressPercentage,
  deriveEnrollmentStatus,
} from '../progress/progress.utils';
import {
  countEnrollmentsForCourse as countCourseEnrollments,
  createEnrollment as createEnrollmentRecord,
  findEnrollmentById,
  findEnrollmentByStudentAndCourse,
  findLeanEnrollmentById,
  listEnrollmentsForCourse,
  listEnrollmentsForStudent,
  countEnrollmentsForStudent,
  saveEnrollment,
} from './enrollment.repository';
import {
  toEnrollmentView,
  type EnrollmentDocument,
  type EnrollmentProgress,
  type EnrollmentView,
  type LeanPopulatedEnrollment,
} from './enrollment.model';
import type {
  CourseEnrollmentListQuery,
  MyEnrollmentListQuery,
  ProgressUpdateInput,
} from './enrollment.validators';

/** A viewer: the authenticated user, or undefined for anonymous requests. */
export type EnrollmentViewer = Pick<AuthenticatedUser, 'id' | 'role'> | undefined;

export interface EnrollmentListView {
  enrollments: EnrollmentView[];
  pagination: PaginationMeta;
}

export interface EnrollmentStatusView {
  enrolled: boolean;
  enrollment: EnrollmentView | null;
}

export interface CourseProgressLessonView {
  lessonId: string;
  sectionId: string;
  title: string;
  type: string;
  durationSeconds: number;
  order: number;
  status: 'not_started' | 'in_progress' | 'completed';
  completedAt?: string;
  lastPositionSeconds: number;
}

export interface CourseProgressView {
  course: { id: string; title: string; slug: string };
  enrollmentStatus: string;
  totalLessons: number;
  completedLessons: number;
  progressPercentage: number;
  lessons: CourseProgressLessonView[];
}

/** Loads a course document or 404s. Invalid ids are 404s, never 500s. */
async function loadCourseOrThrow(courseId: string): Promise<CourseDocument> {
  const course = await findCourseById(assertObjectId(courseId, 'Course'));
  if (course === null) {
    throw notFoundError('Course');
  }
  return course;
}

/** Loads a lesson document or 404s. */
async function loadLessonOrThrow(lessonId: string): Promise<LessonDocument> {
  const lesson = await findLessonById(assertObjectId(lessonId, 'Lesson'));
  if (lesson === null) {
    throw notFoundError('Lesson');
  }
  return lesson;
}

/** True when the viewer owns the course or is an admin. */
function isCourseOwnerOrAdmin(course: CourseDocument, viewer: EnrollmentViewer): boolean {
  if (viewer === undefined) {
    return false;
  }
  return viewer.role === 'admin' || course.instructor.toString() === viewer.id;
}

/** An enrollment that still grants access: active or completed (never withdrawn). */
function hasLearningAccess(
  enrollment: EnrollmentDocument | null,
): enrollment is EnrollmentDocument {
  return (
    enrollment !== null && (enrollment.status === 'active' || enrollment.status === 'completed')
  );
}

/**
 * Loads a course for a learning endpoint (content / progress). Published
 * courses are open to any enrolled student; unpublished courses are 404s
 * to strangers — the owner, an admin, or an enrolled student may still
 * reach them (a course can be unpublished after students enrolled).
 */
async function loadCourseForLearning(
  courseId: string,
  viewer: EnrollmentViewer,
): Promise<CourseDocument> {
  const course = await loadCourseOrThrow(courseId);
  if (course.status === 'published' || isCourseOwnerOrAdmin(course, viewer)) {
    return course;
  }
  if (viewer !== undefined) {
    const enrollment = await findEnrollmentByStudentAndCourse(viewer.id, courseId);
    if (hasLearningAccess(enrollment)) {
      return course;
    }
  }
  throw notFoundError('Course');
}

/** True when the error is a MongoDB duplicate-key violation (code 11000). */
function isDuplicateKeyError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate = error as { code?: unknown };
  return candidate.code === 11000;
}

/** True when the error is a Mongoose optimistic-concurrency conflict. */
function isVersionError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'VersionError'
  );
}

/**
 * Loads the progress row for an enrollment+lesson pair, creating it
 * when missing. A duplicate-key means a concurrent request created
 * the row first — the existing row is returned instead of a 500.
 */
async function findOrCreateProgress(
  enrollmentId: string,
  lessonId: string,
): Promise<LessonProgressDocument> {
  const existingProgress = await findProgressByEnrollmentAndLesson(enrollmentId, lessonId);
  if (existingProgress !== null) {
    return existingProgress;
  }
  try {
    return await createProgress({
      enrollment: new mongoose.Types.ObjectId(enrollmentId),
      lesson: new mongoose.Types.ObjectId(lessonId),
      status: 'not_started',
      lastPositionSeconds: 0,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const createdByOtherRequest = await findProgressByEnrollmentAndLesson(
        enrollmentId,
        lessonId,
      );
      if (createdByOtherRequest !== null) {
        return createdByOtherRequest;
      }
    }
    throw error;
  }
}

/** Applies a progress update to a loaded progress document (no save). */
function applyProgressInput(
  progress: LessonProgressDocument,
  input: ProgressUpdateInput,
): void {
  if (input.status !== undefined) {
    progress.status = input.status;
    if (input.status === 'completed') {
      progress.completedAt = new Date();
    } else {
      progress.completedAt = undefined;
    }
  }
  if (input.lastPositionSeconds !== undefined) {
    progress.lastPositionSeconds = input.lastPositionSeconds;
  }
}

/**
 * Applies a progress update and saves it. When a concurrent request
 * saved the same row first (version conflict), the row is reloaded,
 * the update is reapplied and the save is retried once — a
 * double-click / retry then returns the same 200 as a single request.
 */
async function applyAndSaveProgress(
  progress: LessonProgressDocument,
  enrollmentId: string,
  lessonId: string,
  input: ProgressUpdateInput,
): Promise<LessonProgressDocument> {
  applyProgressInput(progress, input);
  try {
    return await saveProgress(progress);
  } catch (error) {
    if (!isVersionError(error)) {
      throw error;
    }
    const freshProgress = await findProgressByEnrollmentAndLesson(enrollmentId, lessonId);
    if (freshProgress === null) {
      throw error;
    }
    applyProgressInput(freshProgress, input);
    return saveProgress(freshProgress);
  }
}

/** The course's lessons in curriculum order (section order, then lesson order). */
async function listOrderedCourseLessons(courseId: string): Promise<LessonDocument[]> {
  const sections = await listSectionsForCourse(courseId);
  const orderedLessons: LessonDocument[] = [];
  for (const section of sections) {
    const lessons = await listLessonsForSection(section.id as string);
    orderedLessons.push(...lessons);
  }
  return orderedLessons;
}

/**
 * Progress numbers for one enrollment, computed from real data: the
 * course's current lessons and the enrollment's completed rows.
 */
async function buildEnrollmentProgress(
  enrollmentId: string,
  courseId: string,
): Promise<EnrollmentProgress> {
  const orderedLessons = await listOrderedCourseLessons(courseId);
  const totalLessons = orderedLessons.length;
  const completedLessons = await countCompletedForEnrollment(enrollmentId);
  const progressPercentage = calculateProgressPercentage(completedLessons, totalLessons);
  const completedIds = new Set<string>();
  if (totalLessons > 0) {
    const rows = await listProgressForEnrollment(enrollmentId);
    for (const row of rows) {
      if (row.status === 'completed') {
        completedIds.add(row.lesson.toString());
      }
    }
  }
  const nextLessonDocument = orderedLessons.find(
    (lesson) => !completedIds.has(lesson.id as string),
  );
  return {
    progressPercentage,
    completedLessons,
    totalLessons,
    nextLesson:
      nextLessonDocument === undefined
        ? null
        : { id: nextLessonDocument.id as string, title: nextLessonDocument.title },
  };
}

async function buildEnrollmentView(enrollmentId: string): Promise<EnrollmentView> {
  const leanEnrollment = await findLeanEnrollmentById(enrollmentId);
  if (leanEnrollment === null) {
    throw notFoundError('Enrollment');
  }
  const progress = await buildEnrollmentProgress(
    enrollmentId,
    leanEnrollment.course._id.toString(),
  );
  return toEnrollmentView(leanEnrollment, progress);
}

async function buildEnrollmentListViews(
  leanEnrollments: LeanPopulatedEnrollment[],
): Promise<EnrollmentView[]> {
  const views: EnrollmentView[] = [];
  for (const leanEnrollment of leanEnrollments) {
    const progress = await buildEnrollmentProgress(
      leanEnrollment._id.toString(),
      leanEnrollment.course._id.toString(),
    );
    views.push(toEnrollmentView(leanEnrollment, progress));
  }
  return views;
}

/**
 * Re-derives the enrollment status from completion after a progress
 * change: all lessons completed → completed; otherwise active.
 * Withdrawn enrollments are never passed here.
 */
async function refreshEnrollmentCompletion(
  enrollment: EnrollmentDocument,
  courseId: string,
): Promise<void> {
  const orderedLessons = await listOrderedCourseLessons(courseId);
  const completedLessons = await countCompletedForEnrollment(enrollment.id as string);
  const derivedStatus = deriveEnrollmentStatus(completedLessons, orderedLessons.length);
  const wasCompleted = enrollment.status === 'completed';
  if (enrollment.status !== derivedStatus) {
    enrollment.status = derivedStatus;
    try {
      await saveEnrollment(enrollment);
    } catch (error) {
      if (!isVersionError(error)) {
        throw error;
      }
      // A concurrent request flipped the status first. Reload and
      // re-derive: when the fresh record is already in the derived
      // state, the winner already ran the completion side effects.
      const freshEnrollment = await findEnrollmentById(enrollment.id as string);
      if (freshEnrollment === null) {
        throw notFoundError('Enrollment');
      }
      if (freshEnrollment.status === derivedStatus) {
        return;
      }
      freshEnrollment.status = derivedStatus;
      await saveEnrollment(freshEnrollment);
    }
  }
  if (derivedStatus === 'completed' && !wasCompleted) {
    await handleCourseCompletion(enrollment, courseId);
  }
}

/**
 * Runs when an enrollment flips to completed for the first time: the
 * certificate is issued through the real issuance path (idempotent —
 * a second flip returns the existing certificate) and the student is
 * notified. A certificate failure must never break the progress save
 * that triggered it, so errors are logged and swallowed here.
 */
async function handleCourseCompletion(
  enrollment: EnrollmentDocument,
  courseId: string,
): Promise<void> {
  try {
    const course = await findCourseById(courseId);
    if (course === null) {
      return;
    }
    const certificate = await issueCertificateForEnrollment(enrollment);
    await notifyUser({
      userId: enrollment.student.toString(),
      type: 'certificate_issued',
      title: `Certificate issued — ${course.title}`,
      message: `You completed "${course.title}". Your certificate is ready to download.`,
      courseId,
      certificateId: certificate === null ? undefined : certificate.id,
      enrollmentId: enrollment.id as string,
    });
  } catch (error) {
    logger.warn(
      { error, enrollmentId: enrollment.id },
      'Certificate issuance failed after course completion — the enrollment is still completed',
    );
  }
}

/** Notifies the instructor and the student about a (re-)enrollment. */
async function notifyAboutEnrollment(
  studentId: string,
  course: CourseDocument,
  enrollmentId: string,
): Promise<void> {
  const student = await findUserById(studentId);
  if (student === null) {
    return;
  }
  await notifyUser({
    userId: course.instructor.toString(),
    type: 'enrollment_new',
    title: `New enrollment — ${course.title}`,
    message: `${student.name} enrolled in "${course.title}".`,
    courseId: course.id as string,
    enrollmentId,
  });
  await notifyUser({
    userId: studentId,
    type: 'enrollment_confirmed',
    title: `Enrolled — ${course.title}`,
    message: `You are enrolled in "${course.title}". Start learning when you are ready.`,
    courseId: course.id as string,
    enrollmentId,
  });
}

/**
 * POST /courses/:courseId/enroll — students only, free published
 * courses only. Paid courses are rejected with a clear 400: there is
 * no payment system yet (a later sprint), so no fake checkout is built.
 * A withdrawn enrollment is reactivated in place; an active/completed
 * one is a 409. The unique index is the final guard against races.
 */
export async function enrollInCourse(
  studentId: string,
  courseId: string,
): Promise<EnrollmentView> {
  const course = await loadCourseOrThrow(courseId);
  if (course.status !== 'published') {
    throw notFoundError('Course');
  }
  if (course.price > 0) {
    throw badRequestError(
      'Paid enrollment is not available yet — payments arrive in a later sprint. Only free courses can be enrolled in for now.',
    );
  }
  const existing = await findEnrollmentByStudentAndCourse(studentId, courseId);
  if (existing !== null) {
    if (existing.status === 'withdrawn') {
      existing.status = 'active';
      existing.enrolledAt = new Date();
      await saveEnrollment(existing);
      const reactivatedView = await buildEnrollmentView(existing.id as string);
      await notifyAboutEnrollment(studentId, course, existing.id as string);
      return reactivatedView;
    }
    throw conflictError('You are already enrolled in this course');
  }
  try {
    const enrollment = await createEnrollmentRecord({
      student: new mongoose.Types.ObjectId(studentId),
      course: new mongoose.Types.ObjectId(courseId),
      status: 'active',
    });
    const enrollmentView = await buildEnrollmentView(enrollment.id as string);
    await notifyAboutEnrollment(studentId, course, enrollment.id as string);
    return enrollmentView;
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw conflictError('You are already enrolled in this course');
    }
    throw error;
  }
}

/**
 * POST /courses/:courseId/withdraw — the student's own enrollment only.
 * Withdrawn enrollments lose content access; re-enrolling reactivates
 * the same record (see enrollInCourse).
 */
export async function withdrawFromCourse(
  studentId: string,
  courseId: string,
): Promise<EnrollmentView> {
  await loadCourseOrThrow(courseId);
  const enrollment = await findEnrollmentByStudentAndCourse(studentId, courseId);
  if (enrollment === null) {
    throw notFoundError('Enrollment');
  }
  if (enrollment.status === 'withdrawn') {
    throw conflictError('This enrollment is already withdrawn');
  }
  enrollment.status = 'withdrawn';
  await saveEnrollment(enrollment);
  return buildEnrollmentView(enrollment.id as string);
}

/** GET /enrollments/my — the student's own enrollments with real progress. */
export async function listMyEnrollments(
  studentId: string,
  query: MyEnrollmentListQuery,
): Promise<EnrollmentListView> {
  const pagination = buildPaginationParams(query.page, query.limit);
  const [leanEnrollments, totalItems] = await Promise.all([
    listEnrollmentsForStudent(studentId, pagination.skip, pagination.limit, query.status),
    countEnrollmentsForStudent(studentId, query.status),
  ]);
  return {
    enrollments: await buildEnrollmentListViews(leanEnrollments),
    pagination: buildPaginationMeta(totalItems, pagination),
  };
}

/**
 * GET /courses/:courseId/enrollment — the student's own enrollment
 * status for one course. Always 200: `enrolled` is false when there is
 * no enrollment (or a withdrawn one).
 */
export async function getEnrollmentStatus(
  studentId: string,
  courseId: string,
): Promise<EnrollmentStatusView> {
  const viewer: EnrollmentViewer = { id: studentId, role: 'student' };
  await loadCourseForLearning(courseId, viewer);
  const enrollment = await findEnrollmentByStudentAndCourse(studentId, courseId);
  if (enrollment === null) {
    return { enrolled: false, enrollment: null };
  }
  const view = await buildEnrollmentView(enrollment.id as string);
  return { enrolled: hasLearningAccess(enrollment), enrollment: view };
}

/**
 * GET /courses/:courseId/enrollments — the roster, for the owning
 * instructor or an admin. A non-owner instructor gets 403.
 */
export async function listCourseEnrollments(
  courseId: string,
  viewer: EnrollmentViewer,
  query: CourseEnrollmentListQuery,
): Promise<EnrollmentListView> {
  const course = await loadCourseOrThrow(courseId);
  if (!isCourseOwnerOrAdmin(course, viewer)) {
    throw forbiddenError('You do not have permission to perform this action');
  }
  const pagination = buildPaginationParams(query.page, query.limit);
  const [leanEnrollments, totalItems] = await Promise.all([
    listEnrollmentsForCourse(courseId, pagination.skip, pagination.limit, query.status),
    countCourseEnrollments(courseId, query.status),
  ]);
  return {
    enrollments: await buildEnrollmentListViews(leanEnrollments),
    pagination: buildPaginationMeta(totalItems, pagination),
  };
}

/**
 * GET /courses/:courseId/lessons/:lessonId/content — full lesson
 * content, gated: enrolled students (active/completed), the owning
 * instructor, or an admin. Anyone else gets 403; strangers on an
 * unpublished course get 404 (same visibility rule as Sprint 3).
 */
export async function getLessonContent(
  courseId: string,
  lessonId: string,
  viewer: EnrollmentViewer,
): Promise<LessonView> {
  const course = await loadCourseForLearning(courseId, viewer);
  const lesson = await loadLessonOrThrow(lessonId);
  if (lesson.course.toString() !== courseId) {
    throw notFoundError('Lesson');
  }
  if (isCourseOwnerOrAdmin(course, viewer)) {
    return toLessonView(lesson, true);
  }
  if (viewer === undefined) {
    throw forbiddenError('You do not have permission to perform this action');
  }
  const enrollment = await findEnrollmentByStudentAndCourse(viewer.id, courseId);
  if (!hasLearningAccess(enrollment)) {
    throw forbiddenError('Enroll in this course to access its lessons');
  }
  return toLessonView(lesson, true);
}

/** Builds the full per-lesson progress view for one enrollment. */
async function buildCourseProgressView(
  course: CourseDocument,
  enrollment: EnrollmentDocument,
): Promise<CourseProgressView> {
  const courseId = course.id as string;
  const sections = await listSectionsForCourse(courseId);
  const orderedLessons: Array<{
    sectionId: string;
    lesson: LessonDocument;
  }> = [];
  for (const section of sections) {
    const lessons = await listLessonsForSection(section.id as string);
    for (const lesson of lessons) {
      orderedLessons.push({ sectionId: section.id as string, lesson });
    }
  }
  const rows = await listProgressForEnrollment(enrollment.id as string);
  const rowByLessonId = new Map(
    rows.map((row) => [row.lesson.toString(), row] as const),
  );
  const lessonViews: CourseProgressLessonView[] = orderedLessons.map(
    ({ sectionId, lesson }) => {
      const row = rowByLessonId.get(lesson.id as string);
      const lessonView: CourseProgressLessonView = {
        lessonId: lesson.id as string,
        sectionId,
        title: lesson.title,
        type: lesson.type,
        durationSeconds: lesson.durationSeconds,
        order: lesson.order,
        status: row === undefined ? 'not_started' : row.status,
        lastPositionSeconds: row === undefined ? 0 : row.lastPositionSeconds,
      };
      if (row !== undefined && row.completedAt !== undefined) {
        lessonView.completedAt = row.completedAt.toISOString();
      }
      return lessonView;
    },
  );
  const completedLessons = lessonViews.filter(
    (lessonView) => lessonView.status === 'completed',
  ).length;
  return {
    course: { id: courseId, title: course.title, slug: course.slug },
    enrollmentStatus: enrollment.status,
    totalLessons: lessonViews.length,
    completedLessons,
    progressPercentage: calculateProgressPercentage(completedLessons, lessonViews.length),
    lessons: lessonViews,
  };
}

/**
 * POST /courses/:courseId/lessons/:lessonId/progress — the student's
 * own active enrollment only. Completing a lesson stamps completedAt;
 * moving it back clears the stamp. The enrollment flips to `completed`
 * when the last lesson completes (and back to `active` if one is
 * un-completed afterwards).
 */
export async function updateLessonProgress(
  courseId: string,
  lessonId: string,
  studentId: string,
  input: ProgressUpdateInput,
): Promise<CourseProgressView> {
  const viewer: EnrollmentViewer = { id: studentId, role: 'student' };
  const course = await loadCourseForLearning(courseId, viewer);
  const lesson = await loadLessonOrThrow(lessonId);
  if (lesson.course.toString() !== courseId) {
    throw notFoundError('Lesson');
  }
  const enrollment = await findEnrollmentByStudentAndCourse(studentId, courseId);
  if (!hasLearningAccess(enrollment)) {
    throw forbiddenError('Enroll in this course to track progress');
  }
  const enrollmentId = enrollment.id as string;
  const progress = await findOrCreateProgress(enrollmentId, lessonId);
  await applyAndSaveProgress(progress, enrollmentId, lessonId, input);
  if (input.status === 'completed') {
    try {
      await recordLessonCompleted(studentId, courseId, lessonId);
    } catch (error) {
      logger.warn(
        { error, studentId, courseId, lessonId },
        'Gamification award failed; progress save unaffected',
      );
    }
  }
  await refreshEnrollmentCompletion(enrollment, courseId);
  const refreshedEnrollment = await findEnrollmentByStudentAndCourse(studentId, courseId);
  if (refreshedEnrollment === null) {
    throw notFoundError('Enrollment');
  }
  return buildCourseProgressView(course, refreshedEnrollment);
}

/**
 * GET /courses/:courseId/progress — the student's own progress for a
 * course: per-lesson status plus the overall percentage from real data.
 */
export async function getCourseProgress(
  courseId: string,
  studentId: string,
): Promise<CourseProgressView> {
  const viewer: EnrollmentViewer = { id: studentId, role: 'student' };
  const course = await loadCourseForLearning(courseId, viewer);
  const enrollment = await findEnrollmentByStudentAndCourse(studentId, courseId);
  if (!hasLearningAccess(enrollment)) {
    throw forbiddenError('Enroll in this course to track progress');
  }
  return buildCourseProgressView(course, enrollment);
}
