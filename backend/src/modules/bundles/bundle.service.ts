import mongoose from 'mongoose';
import {
  badRequestError,
  conflictError,
  notFoundError,
} from '../../utils/appError';
import { assertObjectId } from '../../utils/ids';
import {
  buildPaginationMeta,
  buildPaginationParams,
  type PaginationMeta,
} from '../../utils/pagination';
import { findCourseById } from '../courses/course.repository';
import {
  createEnrollment as createEnrollmentRecord,
  findEnrollmentByStudentAndCourse,
  saveEnrollment,
} from '../enrollments/enrollment.repository';
import {
  countBundleEnrollments,
  countBundleEnrollmentsForMany,
  countBundles,
  countBundlesForStudent,
  createBundle as createBundleRecord,
  createBundleEnrollment,
  deleteBundleById,
  findBundleById,
  findBundleEnrollment,
  findLeanBundleById,
  listLeanBundles,
  listLeanBundlesForStudent,
  saveBundle,
} from './bundle.repository';
import { toBundleView, type BundleView } from './bundle.model';
import type {
  BundleListQuery,
  CreateBundleInput,
  UpdateBundleInput,
} from './bundle.validators';

export interface BundleListView {
  bundles: BundleView[];
  pagination: PaginationMeta;
}

export interface BundleEnrollmentResult {
  bundle: BundleView;
  /** Per-course enrollment outcomes, in bundle order. */
  enrollments: Array<{ courseId: string; courseTitle: string; status: string }>;
}

/** True when the error is a MongoDB duplicate-key violation (code 11000). */
function isDuplicateKeyError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate = error as { code?: unknown };
  return candidate.code === 11000;
}

/** Loads a bundle document or 404s. Invalid ids are 404s, never 500s. */
async function loadBundleOrThrow(bundleId: string) {
  const bundle = await findBundleById(assertObjectId(bundleId, 'Bundle'));
  if (bundle === null) {
    throw notFoundError('Bundle');
  }
  return bundle;
}

/** Loads a lean populated bundle view or 404s. */
async function loadBundleViewOrThrow(bundleId: string): Promise<BundleView> {
  const bundle = await findLeanBundleById(assertObjectId(bundleId, 'Bundle'));
  if (bundle === null) {
    throw notFoundError('Bundle');
  }
  const enrollmentCount = await countBundleEnrollments(bundleId);
  return toBundleView(bundle, enrollmentCount);
}

/**
 * Validates a bundle's course list: every id must exist, duplicates are
 * removed, and at least two distinct courses must remain.
 */
async function resolveBundleCourses(
  courseIds: string[],
): Promise<mongoose.Types.ObjectId[]> {
  const distinctIds = [...new Set(courseIds)];
  if (distinctIds.length < 2) {
    throw badRequestError('A bundle must contain at least two different courses');
  }
  const resolved: mongoose.Types.ObjectId[] = [];
  for (const courseId of distinctIds) {
    const course = await findCourseById(assertObjectId(courseId, 'Course'));
    if (course === null) {
      throw notFoundError('Course');
    }
    resolved.push(course._id);
  }
  return resolved;
}

async function buildBundleViews(
  leanBundles: Awaited<ReturnType<typeof listLeanBundles>>,
): Promise<BundleView[]> {
  const counts = await countBundleEnrollmentsForMany(
    leanBundles.map((bundle) => bundle._id.toString()),
  );
  return leanBundles.map((bundle) =>
    toBundleView(bundle, counts.get(bundle._id.toString()) ?? 0),
  );
}

/** POST /api/v1/admin/bundles — admin only. */
export async function createBundle(
  adminId: string,
  input: CreateBundleInput,
): Promise<BundleView> {
  const courseObjectIds = await resolveBundleCourses(input.courses);
  const bundle = await createBundleRecord({
    name: input.name,
    description: input.description,
    courses: courseObjectIds,
    price: input.price,
    createdBy: new mongoose.Types.ObjectId(adminId),
  });
  return loadBundleViewOrThrow(bundle.id as string);
}

/** GET /api/v1/bundles and GET /api/v1/admin/bundles — paginated, newest first. */
export async function listBundles(query: BundleListQuery): Promise<BundleListView> {
  const pagination = buildPaginationParams(query.page, query.limit);
  const [leanBundles, totalItems] = await Promise.all([
    listLeanBundles(pagination.skip, pagination.limit),
    countBundles(),
  ]);
  return {
    bundles: await buildBundleViews(leanBundles),
    pagination: buildPaginationMeta(totalItems, pagination),
  };
}

/** GET /api/v1/bundles/:bundleId — any authenticated user. */
export async function getBundle(bundleId: string): Promise<BundleView> {
  return loadBundleViewOrThrow(bundleId);
}

/** PATCH /api/v1/admin/bundles/:bundleId — admin only. */
export async function updateBundle(
  bundleId: string,
  input: UpdateBundleInput,
): Promise<BundleView> {
  const bundle = await loadBundleOrThrow(bundleId);
  if (input.name !== undefined) {
    bundle.name = input.name;
  }
  if (input.description !== undefined) {
    bundle.description = input.description;
  }
  if (input.price !== undefined) {
    bundle.price = input.price;
  }
  if (input.courses !== undefined) {
    bundle.courses = await resolveBundleCourses(input.courses);
  }
  await saveBundle(bundle);
  return loadBundleViewOrThrow(bundleId);
}

/**
 * DELETE /api/v1/admin/bundles/:bundleId — admin only. Removing a bundle
 * never revokes the per-course enrollments it already granted: students
 * keep the access they enrolled into.
 */
export async function deleteBundle(bundleId: string): Promise<void> {
  await loadBundleOrThrow(bundleId);
  await deleteBundleById(bundleId);
}

/**
 * Enrolls one student in one course of a bundle, reusing the enrollment
 * repository — the same create / reactivate / already-enrolled path as
 * the per-course flow. It deliberately does NOT call enrollInCourse:
 * that function rejects paid courses (there is no payment system yet),
 * and a bundle is the purchase vehicle, so the bundle price — not the
 * per-course price — is what the student pays for.
 */
async function enrollStudentInBundleCourse(
  studentId: string,
  courseId: string,
): Promise<{ courseId: string; courseTitle: string; status: string }> {
  const course = await findCourseById(assertObjectId(courseId, 'Course'));
  if (course === null || course.status !== 'published') {
    throw notFoundError('Course');
  }
  const existing = await findEnrollmentByStudentAndCourse(studentId, courseId);
  if (existing !== null) {
    if (existing.status === 'withdrawn') {
      existing.status = 'active';
      existing.enrolledAt = new Date();
      await saveEnrollment(existing);
      return { courseId, courseTitle: course.title, status: 'active' };
    }
    return { courseId, courseTitle: course.title, status: existing.status };
  }
  try {
    const enrollment = await createEnrollmentRecord({
      student: new mongoose.Types.ObjectId(studentId),
      course: new mongoose.Types.ObjectId(courseId),
      status: 'active',
    });
    return { courseId, courseTitle: course.title, status: enrollment.status };
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return { courseId, courseTitle: course.title, status: 'active' };
    }
    throw error;
  }
}

/**
 * POST /api/v1/bundles/:bundleId/enroll — students only. One bundle
 * enrollment creates a real per-course enrollment for EVERY course in
 * the bundle, so existing access checks keep working. Enrolling twice
 * in the same bundle is a 409.
 */
export async function enrollInBundle(
  studentId: string,
  bundleId: string,
): Promise<BundleEnrollmentResult> {
  const bundle = await loadBundleOrThrow(bundleId);
  const existingBundleEnrollment = await findBundleEnrollment(studentId, bundleId);
  if (existingBundleEnrollment !== null) {
    throw conflictError('You are already enrolled in this bundle');
  }
  const enrollments: BundleEnrollmentResult['enrollments'] = [];
  for (const courseId of bundle.courses) {
    const outcome = await enrollStudentInBundleCourse(studentId, courseId.toString());
    enrollments.push(outcome);
  }
  await createBundleEnrollment({
    student: new mongoose.Types.ObjectId(studentId),
    bundle: bundle._id,
  });
  return { bundle: await loadBundleViewOrThrow(bundleId), enrollments };
}

/** GET /api/v1/bundles/my — the student's own bundles, newest first. */
export async function listMyBundles(
  studentId: string,
  query: BundleListQuery,
): Promise<BundleListView> {
  const pagination = buildPaginationParams(query.page, query.limit);
  const [leanBundles, totalItems] = await Promise.all([
    listLeanBundlesForStudent(studentId, pagination.skip, pagination.limit),
    countBundlesForStudent(studentId),
  ]);
  return {
    bundles: await buildBundleViews(leanBundles),
    pagination: buildPaginationMeta(totalItems, pagination),
  };
}
