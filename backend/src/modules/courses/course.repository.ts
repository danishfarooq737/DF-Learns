import mongoose, { type SortOrder } from 'mongoose';
import { sessionOptions } from '../../utils/transaction';
import { EnrollmentModel } from '../enrollments/enrollment.model';
import { QuizAttemptModel } from '../quizzes/quizAttempt.model';
import { QuizModel } from '../quizzes/quiz.model';
import {
  CourseModel,
  type CourseDifficulty,
  type CourseDocument,
  type CourseEngagement,
  type CourseStatus,
} from './course.model';
import type { LeanPopulatedCourse } from './course.model';

export interface CourseListFilters {
  searchText?: string | undefined;
  categoryId?: string | undefined;
  difficulty?: CourseDifficulty | undefined;
  /** 'free' → price 0, 'paid' → price greater than 0. */
  priceFilter?: 'free' | 'paid' | undefined;
  status?: CourseStatus | undefined;
  instructorId?: string | undefined;
}

export type CourseListSort = 'newest' | 'oldest' | 'title' | 'priceAsc' | 'priceDesc';

export interface CourseListParams {
  filters: CourseListFilters;
  sort: CourseListSort;
  skip: number;
  limit: number;
}

export interface CourseListResult {
  courses: LeanPopulatedCourse[];
  totalItems: number;
}

function buildListFilter(filters: CourseListFilters): Record<string, unknown> {
  const queryFilter: Record<string, unknown> = {};
  if (filters.status !== undefined) {
    queryFilter.status = filters.status;
  }
  if (filters.categoryId !== undefined) {
    queryFilter.category = new mongoose.Types.ObjectId(filters.categoryId);
  }
  if (filters.difficulty !== undefined) {
    queryFilter.difficulty = filters.difficulty;
  }
  if (filters.priceFilter === 'free') {
    queryFilter.price = 0;
  } else if (filters.priceFilter === 'paid') {
    queryFilter.price = { $gt: 0 };
  }
  if (filters.instructorId !== undefined) {
    queryFilter.instructor = new mongoose.Types.ObjectId(filters.instructorId);
  }
  if (filters.searchText !== undefined && filters.searchText !== '') {
    queryFilter.$text = { $search: filters.searchText };
  }
  return queryFilter;
}

function buildListSort(
  sort: CourseListSort,
  hasSearchText: boolean,
): { [key: string]: SortOrder | { $meta: string } } {
  if (hasSearchText && sort === 'newest') {
    // Text search without an explicit sort orders by relevance.
    return { score: { $meta: 'textScore' }, createdAt: -1 };
  }
  switch (sort) {
    case 'oldest':
      return { createdAt: 1 };
    case 'title':
      return { title: 1 };
    case 'priceAsc':
      return { price: 1, createdAt: -1 };
    case 'priceDesc':
      return { price: -1, createdAt: -1 };
    case 'newest':
    default:
      return { createdAt: -1 };
  }
}

/**
 * Lists courses with filters, sorting and pagination. Returns lean
 * documents populated with category + instructor so the service can build
 * views without extra queries.
 */
export async function listCourses(params: CourseListParams): Promise<CourseListResult> {
  const queryFilter = buildListFilter(params.filters);
  const hasSearchText =
    params.filters.searchText !== undefined && params.filters.searchText !== '';
  const sort = buildListSort(params.sort, hasSearchText);
  const projection = hasSearchText ? { score: { $meta: 'textScore' } } : undefined;

  const [courses, totalItems] = await Promise.all([
    CourseModel.find(queryFilter, projection)
      .sort(sort)
      .skip(params.skip)
      .limit(params.limit)
      .populate('category', 'name slug')
      .populate('instructor', 'name avatarUrl bio')
      .lean()
      .exec(),
    CourseModel.countDocuments(queryFilter).exec(),
  ]);

  return { courses: courses as unknown as LeanPopulatedCourse[], totalItems };
}

/** Finds a course document by id (for writes). */
export async function findCourseById(courseId: string): Promise<CourseDocument | null> {
  return CourseModel.findById(courseId).exec();
}

/** Lean course with category + instructor populated (for view building). */
export async function findLeanCourseById(
  courseId: string,
): Promise<LeanPopulatedCourse | null> {
  const course = await CourseModel.findById(courseId)
    .populate('category', 'name slug')
    .populate('instructor', 'name avatarUrl bio')
    .lean()
    .exec();
  return course as unknown as LeanPopulatedCourse | null;
}

export async function findCourseBySlug(slug: string): Promise<CourseDocument | null> {
  return CourseModel.findOne({ slug }).exec();
}

export async function createCourse(attributes: {
  title: string;
  slug: string;
  description: string;
  thumbnailUrl?: string | undefined;
  category: mongoose.Types.ObjectId;
  instructor: mongoose.Types.ObjectId;
  difficulty: CourseDifficulty;
  language: string;
  learningObjectives: string[];
  prerequisites: string[];
  tags: string[];
  price: number;
}): Promise<CourseDocument> {
  const course = new CourseModel({
    ...attributes,
    status: 'draft',
  });
  await course.save();
  return course;
}

/** Persists changes made to a loaded course document. */
export async function saveCourse(course: CourseDocument): Promise<CourseDocument> {
  await course.save();
  return course;
}

export async function deleteCourseById(
  courseId: string,
  session?: mongoose.ClientSession,
): Promise<void> {
  await CourseModel.deleteOne({ _id: courseId }, sessionOptions(session)).exec();
}

/**
 * Counts enrollments for a course through the real Enrollment model
 * (Sprint 4). The unique {student, course} index lives on that model;
 * the collection name is still `enrollments`.
 */
export async function countEnrollmentsForCourse(courseId: string): Promise<number> {
  return EnrollmentModel.countDocuments({
    course: new mongoose.Types.ObjectId(courseId),
  }).exec();
}

/** Lesson/section counts and total duration, computed from real lesson data. */
export async function computeCourseStats(courseId: string): Promise<{
  lessonCount: number;
  sectionCount: number;
  totalDurationSeconds: number;
}> {
  const database = mongoose.connection.db;
  if (database === undefined) {
    return { lessonCount: 0, sectionCount: 0, totalDurationSeconds: 0 };
  }
  const courseObjectId = new mongoose.Types.ObjectId(courseId);
  const [lessonStats, sectionCount] = await Promise.all([
    database
      .collection('lessons')
      .aggregate([
        { $match: { course: courseObjectId } },
        {
          $group: {
            _id: null,
            lessonCount: { $sum: 1 },
            totalDurationSeconds: { $sum: '$durationSeconds' },
          },
        },
      ])
      .toArray(),
    database.collection('coursesections').countDocuments({ course: courseObjectId }),
  ]);
  const firstRow = lessonStats[0] as
    | { lessonCount?: number; totalDurationSeconds?: number }
    | undefined;
  return {
    lessonCount: firstRow?.lessonCount ?? 0,
    sectionCount,
    totalDurationSeconds: firstRow?.totalDurationSeconds ?? 0,
  };
}

/** Stats for many courses in one query (catalog cards). */
export async function computeCourseStatsForMany(
  courseIds: string[],
): Promise<
  Map<string, { lessonCount: number; sectionCount: number; totalDurationSeconds: number }>
> {
  const statsByCourseId = new Map<
    string,
    { lessonCount: number; sectionCount: number; totalDurationSeconds: number }
  >();
  for (const courseId of courseIds) {
    statsByCourseId.set(courseId, {
      lessonCount: 0,
      sectionCount: 0,
      totalDurationSeconds: 0,
    });
  }
  const database = mongoose.connection.db;
  if (database === undefined || courseIds.length === 0) {
    return statsByCourseId;
  }
  const courseObjectIds = courseIds.map((courseId) => new mongoose.Types.ObjectId(courseId));
  const [lessonRows, sectionRows] = await Promise.all([
    database
      .collection('lessons')
      .aggregate([
        { $match: { course: { $in: courseObjectIds } } },
        {
          $group: {
            _id: '$course',
            lessonCount: { $sum: 1 },
            totalDurationSeconds: { $sum: '$durationSeconds' },
          },
        },
      ])
      .toArray(),
    database
      .collection('coursesections')
      .aggregate([
        { $match: { course: { $in: courseObjectIds } } },
        { $group: { _id: '$course', sectionCount: { $sum: 1 } } },
      ])
      .toArray(),
  ]);
  for (const row of lessonRows as Array<{
    _id: mongoose.Types.ObjectId;
    lessonCount: number;
    totalDurationSeconds: number;
  }>) {
    const courseId = row._id.toString();
    const existing = statsByCourseId.get(courseId);
    if (existing !== undefined) {
      existing.lessonCount = row.lessonCount;
      existing.totalDurationSeconds = row.totalDurationSeconds;
    }
  }
  for (const row of sectionRows as Array<{
    _id: mongoose.Types.ObjectId;
    sectionCount: number;
  }>) {
    const courseId = row._id.toString();
    const existing = statsByCourseId.get(courseId);
    if (existing !== undefined) {
      existing.sectionCount = row.sectionCount;
    }
  }
  return statsByCourseId;
}

/**
 * Engagement numbers for many courses in two aggregations (Sprint 8):
 * enrollment counts + completion rates from the enrollments collection,
 * and the average quiz score from scored attempts on the courses'
 * quizzes (weighted by attempt count). Courses with no data get zeros
 * and nulls — never invented numbers.
 */
export async function computeCourseEngagementForMany(
  courseIds: string[],
): Promise<Map<string, CourseEngagement>> {
  const engagementByCourseId = new Map<string, CourseEngagement>();
  for (const courseId of courseIds) {
    engagementByCourseId.set(courseId, {
      enrollmentCount: 0,
      completedCount: 0,
      completionRate: null,
      averageQuizScore: null,
      quizAttempts: 0,
    });
  }
  if (courseIds.length === 0) {
    return engagementByCourseId;
  }
  const courseObjectIds = courseIds.map((courseId) => new mongoose.Types.ObjectId(courseId));
  const enrollmentRows = await EnrollmentModel.aggregate<{
    _id: mongoose.Types.ObjectId;
    active: number;
    completed: number;
  }>([
    {
      $match: {
        course: { $in: courseObjectIds },
        status: { $in: ['active', 'completed'] },
      },
    },
    {
      $group: {
        _id: '$course',
        active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
        completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
      },
    },
  ]).exec();
  for (const row of enrollmentRows) {
    const entry = engagementByCourseId.get(row._id.toString());
    if (entry !== undefined) {
      entry.enrollmentCount = row.active + row.completed;
      entry.completedCount = row.completed;
      entry.completionRate =
        entry.enrollmentCount === 0
          ? null
          : Math.round((row.completed / entry.enrollmentCount) * 100);
    }
  }
  const quizzes = await QuizModel.find({ course: { $in: courseObjectIds } })
    .select('_id course')
    .lean()
    .exec();
  const quizCourseById = new Map(
    quizzes.map((quiz) => [quiz._id.toString(), quiz.course.toString()] as const),
  );
  const quizIds = quizzes.map((quiz) => quiz._id);
  if (quizIds.length === 0) {
    return engagementByCourseId;
  }
  const attemptRows = await QuizAttemptModel.aggregate<{
    _id: mongoose.Types.ObjectId;
    averagePercentage: number;
    attempts: number;
  }>([
    {
      $match: {
        quiz: { $in: quizIds },
        status: { $in: ['submitted', 'expired'] },
      },
    },
    {
      $group: {
        _id: '$quiz',
        averagePercentage: { $avg: '$percentage' },
        attempts: { $sum: 1 },
      },
    },
  ]).exec();
  const weightedByCourse = new Map<string, { weightedSum: number; attempts: number }>();
  for (const row of attemptRows) {
    const courseId = quizCourseById.get(row._id.toString());
    if (courseId === undefined) {
      continue;
    }
    const accumulated = weightedByCourse.get(courseId) ?? { weightedSum: 0, attempts: 0 };
    accumulated.weightedSum += row.averagePercentage * row.attempts;
    accumulated.attempts += row.attempts;
    weightedByCourse.set(courseId, accumulated);
  }
  for (const [courseId, accumulated] of weightedByCourse) {
    const entry = engagementByCourseId.get(courseId);
    if (entry !== undefined && accumulated.attempts > 0) {
      entry.averageQuizScore = Math.round(accumulated.weightedSum / accumulated.attempts);
      entry.quizAttempts = accumulated.attempts;
    }
  }
  return engagementByCourseId;
}
