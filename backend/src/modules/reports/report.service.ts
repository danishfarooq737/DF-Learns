import { CourseModel } from '../courses/course.model';
import { listLessonsForCourse } from '../curriculum/lesson.repository';
import { EnrollmentModel } from '../enrollments/enrollment.model';
import { countCompletedForEnrollment } from '../progress/lessonProgress.repository';
import { calculateProgressPercentage } from '../progress/progress.utils';
import { UserModel } from '../users/user.model';

/**
 * CSV report builders (admin only). CSV is built by hand — no new
 * dependency. Every value is escaped per RFC 4180: fields containing a
 * comma, quote or newline are wrapped in double quotes, and embedded
 * double quotes are doubled.
 */

export type ReportType = 'users' | 'enrollments' | 'courses';

/** Escapes one CSV cell. Null/undefined become an empty cell. */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  const text = String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** Joins a header + rows into a CRLF CSV document. */
export function buildCsvDocument(headers: string[], rows: Array<Array<unknown>>): string {
  const lines: string[] = [headers.map((header) => escapeCsvCell(header)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvCell(cell)).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

/** Dated filename, e.g. df-learn-users-2026-11-26.csv. */
export function buildReportFileName(reportType: ReportType): string {
  const today = new Date().toISOString().slice(0, 10);
  return `df-learn-${reportType}-${today}.csv`;
}

/** GET /api/v1/admin/reports/users — id, name, email, role, createdAt. */
export async function buildUsersCsv(): Promise<string> {
  const users = await UserModel.find({})
    .select('name email role createdAt')
    .sort({ createdAt: 1 })
    .lean()
    .exec();
  const rows = users.map((user) => [
    user._id.toString(),
    user.name,
    user.email,
    user.role,
    user.createdAt.toISOString(),
  ]);
  return buildCsvDocument(['id', 'name', 'email', 'role', 'createdAt'], rows);
}

/** GET /api/v1/admin/reports/enrollments — user, course, status, progress, dates. */
export async function buildEnrollmentsCsv(): Promise<string> {
  const enrollments = await EnrollmentModel.find({})
    .sort({ enrolledAt: 1 })
    .populate('student', 'name email')
    .populate('course', 'title')
    .lean()
    .exec();
  const rows: Array<Array<unknown>> = [];
  for (const enrollment of enrollments) {
    const student = enrollment.student as unknown as { name: string; email: string };
    const course = enrollment.course as unknown as { _id: unknown; title: string };
    const courseId = String(course._id);
    const lessons = await listLessonsForCourse(courseId);
    const completedLessons = await countCompletedForEnrollment(enrollment._id.toString());
    rows.push([
      enrollment._id.toString(),
      student.name,
      student.email,
      course.title,
      enrollment.status,
      calculateProgressPercentage(completedLessons, lessons.length),
      completedLessons,
      lessons.length,
      enrollment.enrolledAt.toISOString(),
      enrollment.createdAt.toISOString(),
      enrollment.updatedAt.toISOString(),
    ]);
  }
  return buildCsvDocument(
    [
      'id',
      'studentName',
      'studentEmail',
      'courseTitle',
      'status',
      'progressPercentage',
      'completedLessons',
      'totalLessons',
      'enrolledAt',
      'createdAt',
      'updatedAt',
    ],
    rows,
  );
}

/** GET /api/v1/admin/reports/courses — title, instructor, enrollments, status. */
export async function buildCoursesCsv(): Promise<string> {
  const courses = await CourseModel.find({})
    .sort({ createdAt: 1 })
    .populate('instructor', 'name email')
    .lean()
    .exec();
  const enrollmentRows = await EnrollmentModel.aggregate<{
    _id: unknown;
    count: number;
  }>([
    { $match: { status: { $in: ['active', 'completed'] } } },
    { $group: { _id: '$course', count: { $sum: 1 } } },
  ]).exec();
  const enrollmentCounts = new Map<string, number>();
  for (const row of enrollmentRows) {
    enrollmentCounts.set(String(row._id), row.count);
  }
  const rows = courses.map((course) => {
    const instructor = course.instructor as unknown as { name: string; email: string };
    return [
      course._id.toString(),
      course.title,
      instructor.name,
      instructor.email,
      enrollmentCounts.get(course._id.toString()) ?? 0,
      course.status,
      course.price,
      course.createdAt.toISOString(),
    ];
  });
  return buildCsvDocument(
    ['id', 'title', 'instructorName', 'instructorEmail', 'enrollments', 'status', 'price', 'createdAt'],
    rows,
  );
}

/** Builds the CSV for one report type. */
export async function buildReportCsv(reportType: ReportType): Promise<string> {
  if (reportType === 'users') {
    return buildUsersCsv();
  }
  if (reportType === 'enrollments') {
    return buildEnrollmentsCsv();
  }
  return buildCoursesCsv();
}
