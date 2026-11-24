import { type MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { CategoryModel } from '../modules/categories/category.model';
import { CourseModel } from '../modules/courses/course.model';
import { LessonModel } from '../modules/curriculum/lesson.model';
import { CourseSectionModel } from '../modules/curriculum/section.model';
import { EnrollmentModel } from '../modules/enrollments/enrollment.model';
import { LessonProgressModel } from '../modules/progress/lessonProgress.model';
import { RefreshTokenModel } from '../modules/auth/refreshToken.model';
import { UserModel, type UserRole } from '../modules/users/user.model';
import { startStandaloneTestMongo, stopTestMongo } from './testMongo';
import { hashPassword } from '../utils/password';

/**
 * Enrollment & Learning integration tests against a real in-memory
 * MongoDB (standalone — no enrollment flow needs a transaction).
 *
 * Every test creates fresh users with unique emails: the login rate
 * limit is 5 attempts per 15 minutes per email, so reusing one email
 * across tests would trip it.
 */

const app = createApp();

let mongoServer: MongoMemoryServer;
let userCounter = 0;
let categoryCounter = 0;

const strongPassword = 'StrongPass1';

beforeAll(async () => {
  mongoServer = await startStandaloneTestMongo();
  await CourseModel.ensureIndexes();
  await CategoryModel.ensureIndexes();
  await CourseSectionModel.ensureIndexes();
  await LessonModel.ensureIndexes();
  await EnrollmentModel.ensureIndexes();
  await LessonProgressModel.ensureIndexes();
}, 300_000);

afterAll(async () => {
  await stopTestMongo(mongoServer);
});

beforeEach(async () => {
  await UserModel.deleteMany({});
  await RefreshTokenModel.deleteMany({});
  await CategoryModel.deleteMany({});
  await CourseModel.deleteMany({});
  await CourseSectionModel.deleteMany({});
  await LessonModel.deleteMany({});
  await EnrollmentModel.deleteMany({});
  await LessonProgressModel.deleteMany({});
});

async function createTestUser(role: UserRole): Promise<{ email: string; userId: string }> {
  userCounter += 1;
  const email = `enroll-test-${userCounter}@example.com`;
  const user = new UserModel({
    name: `Test ${role}`,
    email,
    passwordHash: await hashPassword(strongPassword),
    role,
    emailVerified: true,
  });
  await user.save();
  return { email, userId: user.id as string };
}

async function loginAs(role: UserRole): Promise<{ token: string; userId: string }> {
  const { email, userId } = await createTestUser(role);
  const response = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: strongPassword });
  expect(response.status).toBe(200);
  const token = response.body.data.accessToken as string;
  return { token, userId };
}

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

async function createCategoryDirect(): Promise<string> {
  categoryCounter += 1;
  const category = new CategoryModel({
    name: `Enrollment Category ${categoryCounter}`,
    slug: `enrollment-category-${categoryCounter}`,
  });
  await category.save();
  return category.id as string;
}

function coursePayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    title: 'Learn TypeScript',
    description: 'A practical TypeScript course for working developers.',
    difficulty: 'beginner',
    language: 'en',
    learningObjectives: ['Write typed code'],
    prerequisites: [],
    tags: ['typescript'],
    price: 0,
    ...overrides,
  };
}

async function createCourseViaApi(
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const categoryId = await createCategoryDirect();
  const response = await request(app)
    .post('/api/v1/courses')
    .set(bearer(token))
    .send(coursePayload({ categoryId, ...overrides }));
  expect(response.status).toBe(201);
  return response.body.data.course.id as string;
}

async function publishCourseViaApi(
  instructorToken: string,
  adminToken: string,
  courseId: string,
): Promise<void> {
  const submitResponse = await request(app)
    .post(`/api/v1/courses/${courseId}/submit`)
    .set(bearer(instructorToken));
  expect(submitResponse.status).toBe(200);
  const approveResponse = await request(app)
    .post(`/api/v1/courses/${courseId}/approve`)
    .set(bearer(adminToken));
  expect(approveResponse.status).toBe(200);
  const publishResponse = await request(app)
    .post(`/api/v1/courses/${courseId}/publish`)
    .set(bearer(instructorToken));
  expect(publishResponse.status).toBe(200);
}

interface CourseWithLessons {
  courseId: string;
  lessonIds: string[];
}

/** A published course with two text lessons and one video lesson. */
async function createPublishedCourseWithLessons(
  instructorToken: string,
  adminToken: string,
  price = 0,
): Promise<CourseWithLessons> {
  const courseId = await createCourseViaApi(instructorToken, { price });
  const section = await request(app)
    .post(`/api/v1/courses/${courseId}/sections`)
    .set(bearer(instructorToken))
    .send({ title: 'Getting Started' });
  expect(section.status).toBe(201);
  const sectionId = section.body.data.section.id as string;

  const lessonIds: string[] = [];
  const lessons = [
    { title: 'Welcome', type: 'text', content: 'Welcome to the course.', durationSeconds: 120 },
    { title: 'Setup', type: 'text', content: 'Install the tools first.', durationSeconds: 180 },
    {
      title: 'Watch the intro',
      type: 'video',
      content: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      durationSeconds: 300,
    },
  ];
  for (const lesson of lessons) {
    const created = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(instructorToken))
      .send(lesson);
    expect(created.status).toBe(201);
    lessonIds.push(created.body.data.lesson.id as string);
  }
  await publishCourseViaApi(instructorToken, adminToken, courseId);
  return { courseId, lessonIds };
}

async function enrollViaApi(
  studentToken: string,
  courseId: string,
): Promise<request.Response> {
  return request(app).post(`/api/v1/courses/${courseId}/enroll`).set(bearer(studentToken));
}

describe('enrollment', () => {
  it('enrolls a student in a free published course with 0% progress', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId, lessonIds } = await createPublishedCourseWithLessons(
      instructor.token,
      admin.token,
    );

    const response = await enrollViaApi(student.token, courseId);
    expect(response.status).toBe(201);
    expect(response.body.data.enrollment.status).toBe('active');
    expect(response.body.data.enrollment.student.id).toBe(student.userId);
    expect(response.body.data.enrollment.course.id).toBe(courseId);
    expect(response.body.data.enrollment.progressPercentage).toBe(0);
    expect(response.body.data.enrollment.totalLessons).toBe(3);
    expect(response.body.data.enrollment.nextLesson.id).toBe(lessonIds[0]);

    const stored = await EnrollmentModel.findOne({ course: courseId }).exec();
    expect(stored).not.toBeNull();
  });

  it('rejects a duplicate enrollment with 409', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId } = await createPublishedCourseWithLessons(instructor.token, admin.token);

    expect((await enrollViaApi(student.token, courseId)).status).toBe(201);
    const duplicate = await enrollViaApi(student.token, courseId);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');
    expect(await EnrollmentModel.countDocuments({ course: courseId })).toBe(1);
  });

  it('returns 404 for a draft course and 400 for a paid course', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');

    const draftId = await createCourseViaApi(instructor.token);
    const draftEnroll = await enrollViaApi(student.token, draftId);
    expect(draftEnroll.status).toBe(404);

    const { courseId } = await createPublishedCourseWithLessons(
      instructor.token,
      admin.token,
      49,
    );
    const paidEnroll = await enrollViaApi(student.token, courseId);
    expect(paidEnroll.status).toBe(400);
    expect(paidEnroll.body.error.message).toMatch(/not available yet/i);
    expect(await EnrollmentModel.countDocuments({ course: courseId })).toBe(0);
  });

  it('blocks instructors from enrolling and anonymous callers with 401', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId } = await createPublishedCourseWithLessons(instructor.token, admin.token);

    const instructorAttempt = await enrollViaApi(instructor.token, courseId);
    expect(instructorAttempt.status).toBe(403);

    const anonymousAttempt = await request(app).post(`/api/v1/courses/${courseId}/enroll`);
    expect(anonymousAttempt.status).toBe(401);

    // The student enroll itself still works after the rejections.
    expect((await enrollViaApi(student.token, courseId)).status).toBe(201);
  });

  it('withdraws, loses content access, and re-enrolls into the same record', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId, lessonIds } = await createPublishedCourseWithLessons(
      instructor.token,
      admin.token,
    );
    const firstEnroll = await enrollViaApi(student.token, courseId);
    const enrollmentId = firstEnroll.body.data.enrollment.id as string;

    const contentBefore = await request(app)
      .get(`/api/v1/courses/${courseId}/lessons/${lessonIds[0]}/content`)
      .set(bearer(student.token));
    expect(contentBefore.status).toBe(200);

    const withdrawn = await request(app)
      .post(`/api/v1/courses/${courseId}/withdraw`)
      .set(bearer(student.token));
    expect(withdrawn.status).toBe(200);
    expect(withdrawn.body.data.enrollment.status).toBe('withdrawn');
    expect(withdrawn.body.data.enrollment.id).toBe(enrollmentId);

    const contentAfter = await request(app)
      .get(`/api/v1/courses/${courseId}/lessons/${lessonIds[0]}/content`)
      .set(bearer(student.token));
    expect(contentAfter.status).toBe(403);

    const doubleWithdraw = await request(app)
      .post(`/api/v1/courses/${courseId}/withdraw`)
      .set(bearer(student.token));
    expect(doubleWithdraw.status).toBe(409);

    const reEnroll = await enrollViaApi(student.token, courseId);
    expect(reEnroll.status).toBe(201);
    expect(reEnroll.body.data.enrollment.id).toBe(enrollmentId);
    expect(reEnroll.body.data.enrollment.status).toBe('active');
    expect(await EnrollmentModel.countDocuments({ course: courseId })).toBe(1);

    const contentAgain = await request(app)
      .get(`/api/v1/courses/${courseId}/lessons/${lessonIds[0]}/content`)
      .set(bearer(student.token));
    expect(contentAgain.status).toBe(200);
  });

  it('returns 404 when withdrawing without an enrollment', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId } = await createPublishedCourseWithLessons(instructor.token, admin.token);

    const response = await request(app)
      .post(`/api/v1/courses/${courseId}/withdraw`)
      .set(bearer(student.token));
    expect(response.status).toBe(404);
  });

  it('blocks course deletion while a real enrollment exists (409)', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId } = await createPublishedCourseWithLessons(instructor.token, admin.token);
    expect((await enrollViaApi(student.token, courseId)).status).toBe(201);

    const deletion = await request(app)
      .delete(`/api/v1/courses/${courseId}`)
      .set(bearer(instructor.token));
    expect(deletion.status).toBe(409);
    expect(await CourseModel.countDocuments({ _id: courseId })).toBe(1);
  });
});

describe('my enrollments and enrollment status', () => {
  it('lists my enrollments with real progress and pagination', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const first = await createPublishedCourseWithLessons(instructor.token, admin.token);
    const second = await createPublishedCourseWithLessons(instructor.token, admin.token);
    expect((await enrollViaApi(student.token, first.courseId)).status).toBe(201);
    expect((await enrollViaApi(student.token, second.courseId)).status).toBe(201);

    await request(app)
      .post(`/api/v1/courses/${first.courseId}/lessons/${first.lessonIds[0]}/progress`)
      .set(bearer(student.token))
      .send({ status: 'completed' });

    const page = await request(app)
      .get('/api/v1/enrollments/my?limit=1&page=1')
      .set(bearer(student.token));
    expect(page.status).toBe(200);
    expect(page.body.data.enrollments).toHaveLength(1);
    expect(page.body.data.pagination.totalItems).toBe(2);
    expect(page.body.data.pagination.totalPages).toBe(2);

    const all = await request(app).get('/api/v1/enrollments/my').set(bearer(student.token));
    const firstEnrollment = all.body.data.enrollments.find(
      (enrollment: { course: { id: string } }) => enrollment.course.id === first.courseId,
    ) as { progressPercentage: number; completedLessons: number; totalLessons: number };
    expect(firstEnrollment.progressPercentage).toBe(33);
    expect(firstEnrollment.completedLessons).toBe(1);
    expect(firstEnrollment.totalLessons).toBe(3);

    const otherStudent = await loginAs('student');
    const empty = await request(app)
      .get('/api/v1/enrollments/my')
      .set(bearer(otherStudent.token));
    expect(empty.body.data.enrollments).toHaveLength(0);
  });

  it('reports enrolled true/false, and false after withdrawal', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId } = await createPublishedCourseWithLessons(instructor.token, admin.token);

    const before = await request(app)
      .get(`/api/v1/courses/${courseId}/enrollment`)
      .set(bearer(student.token));
    expect(before.status).toBe(200);
    expect(before.body.data.enrolled).toBe(false);
    expect(before.body.data.enrollment).toBeNull();

    await enrollViaApi(student.token, courseId);
    const during = await request(app)
      .get(`/api/v1/courses/${courseId}/enrollment`)
      .set(bearer(student.token));
    expect(during.body.data.enrolled).toBe(true);
    expect(during.body.data.enrollment.status).toBe('active');

    await request(app).post(`/api/v1/courses/${courseId}/withdraw`).set(bearer(student.token));
    const after = await request(app)
      .get(`/api/v1/courses/${courseId}/enrollment`)
      .set(bearer(student.token));
    expect(after.body.data.enrolled).toBe(false);
    expect(after.body.data.enrollment.status).toBe('withdrawn');
  });
});

describe('course roster', () => {
  it('lets the owner instructor and admin list students; blocks strangers and students', async () => {
    const instructor = await loginAs('instructor');
    const otherInstructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId } = await createPublishedCourseWithLessons(instructor.token, admin.token);
    expect((await enrollViaApi(student.token, courseId)).status).toBe(201);

    const owner = await request(app)
      .get(`/api/v1/courses/${courseId}/enrollments`)
      .set(bearer(instructor.token));
    expect(owner.status).toBe(200);
    expect(owner.body.data.enrollments).toHaveLength(1);
    expect(owner.body.data.enrollments[0].student.email).toBeDefined();
    expect(owner.body.data.enrollments[0].progressPercentage).toBe(0);

    const adminView = await request(app)
      .get(`/api/v1/courses/${courseId}/enrollments`)
      .set(bearer(admin.token));
    expect(adminView.status).toBe(200);

    const stranger = await request(app)
      .get(`/api/v1/courses/${courseId}/enrollments`)
      .set(bearer(otherInstructor.token));
    expect(stranger.status).toBe(403);

    const studentAttempt = await request(app)
      .get(`/api/v1/courses/${courseId}/enrollments`)
      .set(bearer(student.token));
    expect(studentAttempt.status).toBe(403);
  });
});

describe('lesson content gating', () => {
  it('serves content to enrolled students, owner and admin — not to others', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const outsider = await loginAs('student');
    const { courseId, lessonIds } = await createPublishedCourseWithLessons(
      instructor.token,
      admin.token,
    );
    const contentUrl = `/api/v1/courses/${courseId}/lessons/${lessonIds[0]}/content`;

    const outsiderAttempt = await request(app).get(contentUrl).set(bearer(outsider.token));
    expect(outsiderAttempt.status).toBe(403);

    const anonymousAttempt = await request(app).get(contentUrl);
    expect(anonymousAttempt.status).toBe(401);

    await enrollViaApi(student.token, courseId);
    const enrolled = await request(app).get(contentUrl).set(bearer(student.token));
    expect(enrolled.status).toBe(200);
    expect(enrolled.body.data.lesson.content).toBe('Welcome to the course.');

    const owner = await request(app).get(contentUrl).set(bearer(instructor.token));
    expect(owner.status).toBe(200);
    expect(owner.body.data.lesson.content).toBe('Welcome to the course.');

    const adminView = await request(app).get(contentUrl).set(bearer(admin.token));
    expect(adminView.status).toBe(200);
  });

  it('returns 404 for a lesson from another course and for a draft course to strangers', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const first = await createPublishedCourseWithLessons(instructor.token, admin.token);
    const second = await createPublishedCourseWithLessons(instructor.token, admin.token);
    await enrollViaApi(student.token, first.courseId);

    const foreignLesson = await request(app)
      .get(`/api/v1/courses/${first.courseId}/lessons/${second.lessonIds[0]}/content`)
      .set(bearer(student.token));
    expect(foreignLesson.status).toBe(404);

    const draftId = await createCourseViaApi(instructor.token);
    const section = await request(app)
      .post(`/api/v1/courses/${draftId}/sections`)
      .set(bearer(instructor.token))
      .send({ title: 'Draft Section' });
    const sectionId = section.body.data.section.id as string;
    const lesson = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(instructor.token))
      .send({ title: 'Draft Lesson', type: 'text', content: 'Hidden.', durationSeconds: 30 });
    const draftLessonId = lesson.body.data.lesson.id as string;

    const strangerDraft = await request(app)
      .get(`/api/v1/courses/${draftId}/lessons/${draftLessonId}/content`)
      .set(bearer(student.token));
    expect(strangerDraft.status).toBe(404);
  });
});

describe('progress tracking', () => {
  it('saves a playback position and marks lessons complete with real percentages', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId, lessonIds } = await createPublishedCourseWithLessons(
      instructor.token,
      admin.token,
    );
    await enrollViaApi(student.token, courseId);

    const position = await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${lessonIds[2]}/progress`)
      .set(bearer(student.token))
      .send({ status: 'in_progress', lastPositionSeconds: 90 });
    expect(position.status).toBe(200);
    const videoRow = position.body.data.lessons.find(
      (lesson: { lessonId: string }) => lesson.lessonId === lessonIds[2],
    ) as { status: string; lastPositionSeconds: number };
    expect(videoRow.status).toBe('in_progress');
    expect(videoRow.lastPositionSeconds).toBe(90);
    expect(position.body.data.progressPercentage).toBe(0);

    const firstComplete = await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${lessonIds[0]}/progress`)
      .set(bearer(student.token))
      .send({ status: 'completed' });
    expect(firstComplete.status).toBe(200);
    expect(firstComplete.body.data.progressPercentage).toBe(33);
    expect(firstComplete.body.data.completedLessons).toBe(1);
    const firstRow = firstComplete.body.data.lessons.find(
      (lesson: { lessonId: string }) => lesson.lessonId === lessonIds[0],
    ) as { completedAt?: string };
    expect(firstRow.completedAt).toBeDefined();

    const progress = await request(app)
      .get(`/api/v1/courses/${courseId}/progress`)
      .set(bearer(student.token));
    expect(progress.status).toBe(200);
    expect(progress.body.data.totalLessons).toBe(3);
    expect(progress.body.data.lessons).toHaveLength(3);
    expect(progress.body.data.enrollmentStatus).toBe('active');
  });

  it('marks the enrollment completed when the last lesson completes, and reverts on un-complete', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId, lessonIds } = await createPublishedCourseWithLessons(
      instructor.token,
      admin.token,
    );
    await enrollViaApi(student.token, courseId);

    for (const lessonId of lessonIds) {
      const response = await request(app)
        .post(`/api/v1/courses/${courseId}/lessons/${lessonId}/progress`)
        .set(bearer(student.token))
        .send({ status: 'completed' });
      expect(response.status).toBe(200);
    }

    const done = await request(app)
      .get(`/api/v1/courses/${courseId}/progress`)
      .set(bearer(student.token));
    expect(done.body.data.progressPercentage).toBe(100);
    expect(done.body.data.enrollmentStatus).toBe('completed');

    const status = await request(app)
      .get(`/api/v1/courses/${courseId}/enrollment`)
      .set(bearer(student.token));
    expect(status.body.data.enrollment.status).toBe('completed');

    const reopened = await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${lessonIds[0]}/progress`)
      .set(bearer(student.token))
      .send({ status: 'in_progress' });
    expect(reopened.body.data.progressPercentage).toBe(67);
    expect(reopened.body.data.enrollmentStatus).toBe('active');
    const reopenedRow = reopened.body.data.lessons.find(
      (lesson: { lessonId: string }) => lesson.lessonId === lessonIds[0],
    ) as { completedAt?: string };
    expect(reopenedRow.completedAt).toBeUndefined();
  });

  it('blocks progress for non-enrolled students and rejects invalid input', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const outsider = await loginAs('student');
    const { courseId, lessonIds } = await createPublishedCourseWithLessons(
      instructor.token,
      admin.token,
    );
    await enrollViaApi(student.token, courseId);

    const outsiderAttempt = await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${lessonIds[0]}/progress`)
      .set(bearer(outsider.token))
      .send({ status: 'completed' });
    expect(outsiderAttempt.status).toBe(403);

    const outsiderRead = await request(app)
      .get(`/api/v1/courses/${courseId}/progress`)
      .set(bearer(outsider.token));
    expect(outsiderRead.status).toBe(403);

    const emptyBody = await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${lessonIds[0]}/progress`)
      .set(bearer(student.token))
      .send({});
    expect(emptyBody.status).toBe(400);

    const negativePosition = await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${lessonIds[0]}/progress`)
      .set(bearer(student.token))
      .send({ lastPositionSeconds: -5 });
    expect(negativePosition.status).toBe(400);

    const second = await createPublishedCourseWithLessons(instructor.token, admin.token);
    const foreignLesson = await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${second.lessonIds[0]}/progress`)
      .set(bearer(student.token))
      .send({ status: 'completed' });
    expect(foreignLesson.status).toBe(404);
  });

  it('removes progress rows when a lesson is deleted', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId, lessonIds } = await createPublishedCourseWithLessons(
      instructor.token,
      admin.token,
    );
    await enrollViaApi(student.token, courseId);
    await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${lessonIds[0]}/progress`)
      .set(bearer(student.token))
      .send({ status: 'completed' });
    expect(await LessonProgressModel.countDocuments({})).toBe(1);

    const deletion = await request(app)
      .delete(`/api/v1/lessons/${lessonIds[0]}`)
      .set(bearer(instructor.token));
    expect(deletion.status).toBe(200);
    expect(await LessonProgressModel.countDocuments({})).toBe(0);

    const progress = await request(app)
      .get(`/api/v1/courses/${courseId}/progress`)
      .set(bearer(student.token));
    expect(progress.body.data.totalLessons).toBe(2);
    expect(progress.body.data.progressPercentage).toBe(0);
  });
});
