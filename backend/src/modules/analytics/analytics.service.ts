import mongoose from 'mongoose';
import { notFoundError } from '../../utils/appError';
import { assertObjectId } from '../../utils/ids';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import { summarizeUsageForAdmin } from '../ai/aiUsage.repository';
import type { AiUsageSummaryEntry } from '../ai/aiUsage.model';
import { CertificateModel } from '../certificates/certificate.model';
import { findCourseById } from '../courses/course.repository';
import { computeCourseEngagementForMany } from '../courses/course.repository';
import type { CourseStatus } from '../courses/course.model';
import { CourseModel } from '../courses/course.model';
import { listLessonsForCourse } from '../curriculum/lesson.repository';
import { EnrollmentModel } from '../enrollments/enrollment.model';
import { LessonProgressModel } from '../progress/lessonProgress.model';
import { listQuizAttempts } from '../quizzes/quiz.service';
import type { QuestionStatView } from '../quizzes/quiz.service';
import { QuizAttemptModel } from '../quizzes/quizAttempt.model';
import { QuizModel } from '../quizzes/quiz.model';
import type { QuizView } from '../quizzes/quiz.model';

/**
 * Analytics & admin reporting (brief §8). Every number comes from a
 * real MongoDB aggregation over the live collections — nothing here is
 * hardcoded, sampled or invented. An empty database honestly reports
 * zeros and empty lists.
 *
 * Two counting conventions, used consistently everywhere in this file:
 * - "enrolled" means an active or completed enrollment. Withdrawn
 *   enrollments are a deliberate student action, not a learning
 *   population, so they never count toward enrollment counts or
 *   completion rates (they are still reported separately in the admin
 *   overview totals).
 * - A "submitted" quiz attempt means status submitted or expired (the
 *   attempts that count toward maxAttempts, per Sprint 5). In-progress
 *   and abandoned attempts are unscored and never affect pass rates or
 *   averages.
 */

export type AnalyticsViewer = Pick<AuthenticatedUser, 'id' | 'role'>;

const SCORED_ATTEMPT_STATUSES: readonly string[] = ['submitted', 'expired'];

export interface AdminOverviewView {
  users: {
    total: number;
    byRole: { student: number; instructor: number; admin: number };
  };
  courses: { total: number; byStatus: Record<CourseStatus, number> };
  enrollments: { total: number; active: number; completed: number; withdrawn: number };
  certificates: { total: number };
  quizAttempts: {
    total: number;
    submitted: number;
    passed: number;
    /** Null when no attempt has been submitted yet. */
    passRate: number | null;
    /** Null when no attempt has been submitted yet. */
    averagePercentage: number | null;
  };
  aiUsage: {
    totalRequests: number;
    totalTokensUsed: number | null;
    byFeature: Array<AiUsageSummaryEntry & { uniqueUsers: number }>;
  };
}

export interface TrendDayView {
  date: string;
  newUsers: number;
  newEnrollments: number;
  completedEnrollments: number;
  certificatesIssued: number;
}

export interface AdminTrendsView {
  days: number;
  startDate: string;
  endDate: string;
  series: TrendDayView[];
}

export interface InstructorCourseSummaryView {
  courseId: string;
  courseTitle: string;
  courseStatus: CourseStatus;
  enrollmentCount: number;
  completedCount: number;
  /** Null when nobody is enrolled yet. */
  completionRate: number | null;
  /** Null when no attempt has been submitted yet. */
  averageQuizScore: number | null;
  quizAttempts: number;
  studentsTaught: number;
}

export interface InstructorOverviewView {
  totalCourses: number;
  totalStudentsTaught: number;
  totalEnrollments: number;
  courses: InstructorCourseSummaryView[];
}

export interface InstructorLessonCompletionView {
  lessonId: string;
  title: string;
  order: number;
  completedCount: number;
  enrolledStudents: number;
  /** Null when nobody is enrolled yet. */
  completionRate: number | null;
}

export interface InstructorQuizAnalyticsView {
  quiz: QuizView;
  totalAttempts: number;
  submittedAttempts: number;
  passedAttempts: number;
  passRate: number | null;
  averagePercentage: number | null;
  questions: QuestionStatView[];
}

export interface InstructorCourseAnalyticsView {
  course: { id: string; title: string; status: CourseStatus };
  enrollmentCount: number;
  completedCount: number;
  completionRate: number | null;
  studentsTaught: number;
  lessons: InstructorLessonCompletionView[];
  quizzes: InstructorQuizAnalyticsView[];
}

export interface BestSellerView {
  courseId: string;
  courseTitle: string;
  instructorName: string;
  enrollmentCount: number;
  completedCount: number;
  /** Null when nobody is enrolled yet. */
  completionRate: number | null;
}

export interface StuckLessonView {
  lessonId: string;
  title: string;
  order: number;
  completedCount: number;
  enrolledStudents: number;
  /** Null when nobody is enrolled yet. */
  completionRate: number | null;
  /** Null when nobody is enrolled yet — otherwise 100 minus the completion rate. */
  dropOffRate: number | null;
}

export interface StuckLessonsView {
  course: { id: string; title: string; status: CourseStatus };
  enrollmentCount: number;
  lessons: StuckLessonView[];
}

export interface EnrollmentTrendDayView {
  date: string;
  newEnrollments: number;
}

export interface EnrollmentTrendsView {
  startDate: string;
  endDate: string;
  totalEnrollments: number;
  series: EnrollmentTrendDayView[];
}

/**
 * GET /api/v1/admin/analytics/best-sellers — courses ranked by
 * enrollment count (active + completed only; withdrawn never counts).
 * The instructor version filters to the instructor's own courses.
 */
export async function getBestSellingCourses(
  limit: number,
  instructorId?: string,
): Promise<BestSellerView[]> {
  const match: Record<string, unknown> = { status: { $in: ['active', 'completed'] } };
  if (instructorId !== undefined) {
    const ownCourses = await CourseModel.find({
      instructor: new mongoose.Types.ObjectId(instructorId),
    })
      .select('_id')
      .lean()
      .exec();
    match.course = { $in: ownCourses.map((course) => course._id) };
  }
  const rows = await EnrollmentModel.aggregate<{
    _id: mongoose.Types.ObjectId;
    enrollmentCount: number;
    completedCount: number;
  }>([
    { $match: match },
    {
      $group: {
        _id: '$course',
        enrollmentCount: { $sum: 1 },
        completedCount: {
          $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
        },
      },
    },
    { $sort: { enrollmentCount: -1, _id: 1 } },
    { $limit: limit },
  ]).exec();
  if (rows.length === 0) {
    return [];
  }
  const courses = await CourseModel.find({ _id: { $in: rows.map((row) => row._id) } })
    .populate('instructor', 'name')
    .lean()
    .exec();
  const courseById = new Map(
    courses.map((course) => [course._id.toString(), course] as const),
  );
  const bestSellers: BestSellerView[] = [];
  for (const row of rows) {
    const course = courseById.get(row._id.toString());
    if (course === undefined) {
      continue;
    }
    const instructor = course.instructor as unknown as { name: string };
    bestSellers.push({
      courseId: row._id.toString(),
      courseTitle: course.title,
      instructorName: instructor.name,
      enrollmentCount: row.enrollmentCount,
      completedCount: row.completedCount,
      completionRate: percentageOrNull(row.completedCount, row.enrollmentCount),
    });
  }
  return bestSellers;
}

/**
 * GET .../courses/:courseId/stuck-lessons — the course's lessons
 * ordered by completion rate ascending, so the lessons where students
 * get stuck come first. Lessons nobody completed yet (0%) top the
 * list; lessons with no enrollments at all have a null rate and sort
 * last. The instructor version reuses the same ownership check as the
 * existing course analytics (non-owners get a 404).
 */
export async function getStuckLessons(
  courseId: string,
  viewer: AnalyticsViewer,
  limit: number,
): Promise<StuckLessonsView> {
  const analytics = await getInstructorCourseAnalytics(courseId, viewer);
  const stuckLessons: StuckLessonView[] = analytics.lessons
    .map((lesson) => ({
      lessonId: lesson.lessonId,
      title: lesson.title,
      order: lesson.order,
      completedCount: lesson.completedCount,
      enrolledStudents: lesson.enrolledStudents,
      completionRate: lesson.completionRate,
      dropOffRate: lesson.completionRate === null ? null : 100 - lesson.completionRate,
    }))
    .sort((first, second) => {
      if (first.completionRate === null && second.completionRate === null) {
        return first.order - second.order;
      }
      if (first.completionRate === null) {
        return 1;
      }
      if (second.completionRate === null) {
        return -1;
      }
      if (first.completionRate !== second.completionRate) {
        return first.completionRate - second.completionRate;
      }
      return first.order - second.order;
    })
    .slice(0, limit);
  return {
    course: analytics.course,
    enrollmentCount: analytics.enrollmentCount,
    lessons: stuckLessons,
  };
}

/**
 * GET /api/v1/admin/analytics/enrollment-trends — per-day new
 * enrollments (active + completed + withdrawn, by enrolledAt) over an
 * explicit date range (max 90 days). Every day in the range appears,
 * even with zero enrollments.
 */
export async function getEnrollmentTrends(
  startDate: string,
  endDate: string,
): Promise<EnrollmentTrendsView> {
  const windowStart = startOfUtcDay(new Date(`${startDate}T00:00:00.000Z`));
  const windowEnd = startOfUtcDay(new Date(`${endDate}T00:00:00.000Z`));
  const dayCount =
    Math.round((windowEnd.getTime() - windowStart.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  const nextDayEnd = new Date(windowEnd.getTime() + 24 * 60 * 60 * 1000);
  const counts = new Map<string, number>();
  const database = mongoose.connection.db;
  if (database !== undefined) {
    const rows = await database
      .collection('enrollments')
      .aggregate<DayCountRow>([
        {
          $match: {
            enrolledAt: { $gte: windowStart, $lt: nextDayEnd },
          },
        },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$enrolledAt' } },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray();
    for (const row of rows) {
      counts.set(row._id, row.count);
    }
  }
  const series: EnrollmentTrendDayView[] = [];
  let totalEnrollments = 0;
  for (let dayIndex = 0; dayIndex < dayCount; dayIndex += 1) {
    const day = new Date(windowStart.getTime() + dayIndex * 24 * 60 * 60 * 1000);
    const dayKey = formatUtcDay(day);
    const newEnrollments = counts.get(dayKey) ?? 0;
    totalEnrollments += newEnrollments;
    series.push({ date: dayKey, newEnrollments });
  }
  return { startDate, endDate, totalEnrollments, series };
}

function percentageOrNull(numerator: number, denominator: number): number | null {
  if (denominator === 0) {
    return null;
  }
  return Math.round((numerator / denominator) * 100);
}

/** The start of a UTC day (trends are computed in UTC, documented in the API docs). */
function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function formatUtcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

interface GroupedCountRow {
  _id: string;
  count: number;
}

/** Counts documents grouped by one field value, via an aggregation pipeline. */
async function countGroupedByField(
  collectionName: string,
  fieldName: string,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const database = mongoose.connection.db;
  if (database === undefined) {
    return counts;
  }
  const rows = await database
    .collection(collectionName)
    .aggregate<GroupedCountRow>([
      { $group: { _id: `$${fieldName}`, count: { $sum: 1 } } },
    ])
    .toArray();
  for (const row of rows) {
    counts.set(row._id, row.count);
  }
  return counts;
}

async function countUsersByRole(): Promise<{
  total: number;
  byRole: { student: number; instructor: number; admin: number };
}> {
  const byRole = await countGroupedByField('users', 'role');
  const studentCount = byRole.get('student') ?? 0;
  const instructorCount = byRole.get('instructor') ?? 0;
  const adminCount = byRole.get('admin') ?? 0;
  return {
    total: studentCount + instructorCount + adminCount,
    byRole: { student: studentCount, instructor: instructorCount, admin: adminCount },
  };
}

const COURSE_STATUS_ORDER: readonly CourseStatus[] = [
  'draft',
  'submitted',
  'approved',
  'published',
  'archived',
];

async function countCoursesByStatus(): Promise<{
  total: number;
  byStatus: Record<CourseStatus, number>;
}> {
  const byStatus = await countGroupedByField('courses', 'status');
  const result = {} as Record<CourseStatus, number>;
  let total = 0;
  for (const status of COURSE_STATUS_ORDER) {
    const count = byStatus.get(status) ?? 0;
    result[status] = count;
    total += count;
  }
  return { total, byStatus: result };
}

async function countEnrollmentsByStatus(): Promise<{
  total: number;
  active: number;
  completed: number;
  withdrawn: number;
}> {
  const byStatus = await countGroupedByField('enrollments', 'status');
  const active = byStatus.get('active') ?? 0;
  const completed = byStatus.get('completed') ?? 0;
  const withdrawn = byStatus.get('withdrawn') ?? 0;
  return { total: active + completed + withdrawn, active, completed, withdrawn };
}

interface QuizAttemptAggregateRow {
  total: number;
  submitted: number;
  passed: number;
}

async function summarizeQuizAttempts(): Promise<{
  total: number;
  submitted: number;
  passed: number;
  passRate: number | null;
  averagePercentage: number | null;
}> {
  const [countRows, averageRows] = await Promise.all([
    QuizAttemptModel.aggregate<QuizAttemptAggregateRow>([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          submitted: {
            $sum: { $cond: [{ $in: ['$status', SCORED_ATTEMPT_STATUSES] }, 1, 0] },
          },
          passed: { $sum: { $cond: ['$passed', 1, 0] } },
        },
      },
    ]).exec(),
    QuizAttemptModel.aggregate<{ averagePercentage: number }>([
      { $match: { status: { $in: SCORED_ATTEMPT_STATUSES } } },
      { $group: { _id: null, averagePercentage: { $avg: '$percentage' } } },
    ]).exec(),
  ]);
  const counts = countRows[0] ?? { total: 0, submitted: 0, passed: 0 };
  const averageRow = averageRows[0];
  return {
    total: counts.total,
    submitted: counts.submitted,
    passed: counts.passed,
    passRate: percentageOrNull(counts.passed, counts.submitted),
    averagePercentage:
      averageRow === undefined ? null : Math.round(averageRow.averagePercentage),
  };
}

/** GET /api/v1/admin/analytics/overview — platform totals from real aggregations. */
export async function getAdminOverview(): Promise<AdminOverviewView> {
  const [users, courses, enrollments, quizAttempts, aiUsage, certificateCount] =
    await Promise.all([
      countUsersByRole(),
      countCoursesByStatus(),
      countEnrollmentsByStatus(),
      summarizeQuizAttempts(),
      summarizeUsageForAdmin(),
      CertificateModel.countDocuments({}).exec(),
    ]);
  const totalRequests = aiUsage.reduce((total, entry) => total + entry.requestCount, 0);
  const totalTokensUsed = aiUsage.reduce<number | null>((total, entry) => {
    if (entry.tokensUsed === null) {
      return total;
    }
    return (total ?? 0) + entry.tokensUsed;
  }, null);
  return {
    users,
    courses,
    enrollments,
    certificates: { total: certificateCount },
    quizAttempts,
    aiUsage: { totalRequests, totalTokensUsed, byFeature: aiUsage },
  };
}

interface DayCountRow {
  _id: string;
  count: number;
}

/**
 * Counts documents per UTC day inside a window, grouping by one date
 * field. Days with no documents are absent from the result — the
 * caller zero-fills them.
 */
async function countByDay(
  collectionName: string,
  dateField: string,
  windowStart: Date,
  extraMatch: Record<string, unknown> = {},
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const database = mongoose.connection.db;
  if (database === undefined) {
    return counts;
  }
  const rows = await database
    .collection(collectionName)
    .aggregate<DayCountRow>([
      { $match: { [dateField]: { $gte: windowStart }, ...extraMatch } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: `$${dateField}` } },
          count: { $sum: 1 },
        },
      },
    ])
    .toArray();
  for (const row of rows) {
    counts.set(row._id, row.count);
  }
  return counts;
}

/**
 * GET /api/v1/admin/analytics/trends — per-day counts over the last
 * `days` days (ending today, UTC). Every day in the window appears,
 * even with zero activity. Completed enrollments are counted by
 * `updatedAt` of enrollments currently completed — the closest
 * available signal for the completion moment.
 */
export async function getAdminTrends(days: number): Promise<AdminTrendsView> {
  const todayStart = startOfUtcDay(new Date());
  const windowStart = new Date(todayStart.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
  const [usersByDay, enrollmentsByDay, completedByDay, certificatesByDay] = await Promise.all([
    countByDay('users', 'createdAt', windowStart),
    countByDay('enrollments', 'enrolledAt', windowStart),
    countByDay('enrollments', 'updatedAt', windowStart, { status: 'completed' }),
    countByDay('certificates', 'issuedAt', windowStart),
  ]);
  const series: TrendDayView[] = [];
  for (let dayIndex = 0; dayIndex < days; dayIndex += 1) {
    const day = new Date(windowStart.getTime() + dayIndex * 24 * 60 * 60 * 1000);
    const dayKey = formatUtcDay(day);
    series.push({
      date: dayKey,
      newUsers: usersByDay.get(dayKey) ?? 0,
      newEnrollments: enrollmentsByDay.get(dayKey) ?? 0,
      completedEnrollments: completedByDay.get(dayKey) ?? 0,
      certificatesIssued: certificatesByDay.get(dayKey) ?? 0,
    });
  }
  return {
    days,
    startDate: formatUtcDay(windowStart),
    endDate: formatUtcDay(todayStart),
    series,
  };
}

interface EnrollmentAggregateRow {
  _id: mongoose.Types.ObjectId;
  students: mongoose.Types.ObjectId[];
}

/**
 * Per-course enrollment + quiz-score numbers for a set of courses.
 * Enrollment and quiz numbers come from the shared engagement
 * aggregation (course.repository); the distinct-student lists come
 * from one more aggregation here. Courses with no data get zeros.
 */
async function summarizeCourses(
  courseIds: mongoose.Types.ObjectId[],
): Promise<
  Map<
    string,
    {
      enrollmentCount: number;
      completedCount: number;
      students: mongoose.Types.ObjectId[];
      averageQuizScore: number | null;
      quizAttempts: number;
    }
  >
> {
  const summary = new Map<
    string,
    {
      enrollmentCount: number;
      completedCount: number;
      students: mongoose.Types.ObjectId[];
      averageQuizScore: number | null;
      quizAttempts: number;
    }
  >();
  for (const courseId of courseIds) {
    summary.set(courseId.toString(), {
      enrollmentCount: 0,
      completedCount: 0,
      students: [],
      averageQuizScore: null,
      quizAttempts: 0,
    });
  }
  if (courseIds.length === 0) {
    return summary;
  }
  const engagementByCourse = await computeCourseEngagementForMany(
    courseIds.map((courseId) => courseId.toString()),
  );
  for (const [courseId, engagement] of engagementByCourse) {
    const entry = summary.get(courseId);
    if (entry !== undefined) {
      entry.enrollmentCount = engagement.enrollmentCount;
      entry.completedCount = engagement.completedCount;
      entry.averageQuizScore = engagement.averageQuizScore;
      entry.quizAttempts = engagement.quizAttempts;
    }
  }
  const studentRows = await EnrollmentModel.aggregate<EnrollmentAggregateRow>([
    { $match: { course: { $in: courseIds }, status: { $in: ['active', 'completed'] } } },
    {
      $group: {
        _id: '$course',
        students: { $addToSet: '$student' },
      },
    },
  ]).exec();
  for (const row of studentRows) {
    const entry = summary.get(row._id.toString());
    if (entry !== undefined) {
      entry.students = row.students;
    }
  }
  return summary;
}

/** GET /api/v1/instructor/analytics/overview — the instructor's own courses only. */
export async function getInstructorOverview(
  instructorId: string,
): Promise<InstructorOverviewView> {
  const instructorObjectId = new mongoose.Types.ObjectId(instructorId);
  const courses = await CourseModel.find({ instructor: instructorObjectId })
    .select('title status')
    .sort({ createdAt: -1 })
    .lean()
    .exec();
  const courseIds = courses.map((course) => course._id);
  const summaryByCourse = await summarizeCourses(courseIds);
  const allStudents = new Set<string>();
  let totalEnrollments = 0;
  const courseSummaries: InstructorCourseSummaryView[] = courses.map((course) => {
    const summary = summaryByCourse.get(course._id.toString()) ?? {
      enrollmentCount: 0,
      completedCount: 0,
      students: [],
      averageQuizScore: null,
      quizAttempts: 0,
    };
    for (const studentId of summary.students) {
      allStudents.add(studentId.toString());
    }
    totalEnrollments += summary.enrollmentCount;
    return {
      courseId: course._id.toString(),
      courseTitle: course.title,
      courseStatus: course.status,
      enrollmentCount: summary.enrollmentCount,
      completedCount: summary.completedCount,
      completionRate: percentageOrNull(summary.completedCount, summary.enrollmentCount),
      averageQuizScore: summary.averageQuizScore,
      quizAttempts: summary.quizAttempts,
      studentsTaught: summary.students.length,
    };
  });
  return {
    totalCourses: courses.length,
    totalStudentsTaught: allStudents.size,
    totalEnrollments,
    courses: courseSummaries,
  };
}

/** Loads a course for instructor analytics, or 404s (also for non-owners — existence-hiding). */
async function loadCourseForInstructorAnalytics(
  courseId: string,
  viewer: AnalyticsViewer,
): Promise<{ id: string; title: string; status: CourseStatus; instructorId: string }> {
  const course = await findCourseById(assertObjectId(courseId, 'Course'));
  if (course === null) {
    throw notFoundError('Course');
  }
  if (viewer.role !== 'admin' && course.instructor.toString() !== viewer.id) {
    throw notFoundError('Course');
  }
  return {
    id: course.id as string,
    title: course.title,
    status: course.status,
    instructorId: course.instructor.toString(),
  };
}

/**
 * GET /api/v1/instructor/analytics/courses/:courseId — per-lesson
 * completion counts and per-question correct rates for one of the
 * instructor's own courses. The per-quiz numbers reuse the Sprint 5
 * instructor analytics (listQuizAttempts) instead of recomputing them.
 */
export async function getInstructorCourseAnalytics(
  courseId: string,
  viewer: AnalyticsViewer,
): Promise<InstructorCourseAnalyticsView> {
  const course = await loadCourseForInstructorAnalytics(courseId, viewer);
  const courseObjectId = new mongoose.Types.ObjectId(course.id);
  const enrollments = await EnrollmentModel.find({
    course: courseObjectId,
    status: { $in: ['active', 'completed'] },
  })
    .select('_id student status')
    .lean()
    .exec();
  const enrollmentIds = enrollments.map((enrollment) => enrollment._id);
  const enrolledStudents = new Set(enrollments.map((enrollment) => enrollment.student.toString()));
  const completedCount = enrollments.filter(
    (enrollment) => enrollment.status === 'completed',
  ).length;
  const enrollmentCount = enrollments.length;

  const lessons = await listLessonsForCourse(course.id);
  const completedByLesson = new Map<string, number>();
  if (enrollmentIds.length > 0) {
    const progressRows = await LessonProgressModel.aggregate<{
      _id: mongoose.Types.ObjectId;
      count: number;
    }>([
      {
        $match: {
          enrollment: { $in: enrollmentIds },
          status: 'completed',
        },
      },
      { $group: { _id: '$lesson', count: { $sum: 1 } } },
    ]).exec();
    for (const row of progressRows) {
      completedByLesson.set(row._id.toString(), row.count);
    }
  }
  const lessonViews: InstructorLessonCompletionView[] = lessons.map((lesson) => {
    const lessonCompletedCount = completedByLesson.get(lesson.id as string) ?? 0;
    return {
      lessonId: lesson.id as string,
      title: lesson.title,
      order: lesson.order,
      completedCount: lessonCompletedCount,
      enrolledStudents: enrollmentCount,
      completionRate: percentageOrNull(lessonCompletedCount, enrollmentCount),
    };
  });

  const quizzes = await QuizModel.find({ course: courseObjectId }).sort({ createdAt: 1 }).exec();
  const quizAnalytics: InstructorQuizAnalyticsView[] = [];
  for (const quiz of quizzes) {
    const analytics = await listQuizAttempts(quiz.id as string, viewer, {
      page: 1,
      limit: 1,
    });
    quizAnalytics.push({
      quiz: analytics.quiz,
      totalAttempts: analytics.totalAttempts,
      submittedAttempts: analytics.submittedAttempts,
      passedAttempts: analytics.passedAttempts,
      passRate: analytics.passRate,
      averagePercentage: analytics.averagePercentage,
      questions: analytics.questions,
    });
  }

  return {
    course: { id: course.id, title: course.title, status: course.status },
    enrollmentCount,
    completedCount,
    completionRate: percentageOrNull(completedCount, enrollmentCount),
    studentsTaught: enrolledStudents.size,
    lessons: lessonViews,
    quizzes: quizAnalytics,
  };
}
