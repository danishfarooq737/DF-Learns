import { type MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { CategoryModel } from '../modules/categories/category.model';
import { CourseModel } from '../modules/courses/course.model';
import { LessonModel } from '../modules/curriculum/lesson.model';
import { CourseSectionModel } from '../modules/curriculum/section.model';
import { EnrollmentModel } from '../modules/enrollments/enrollment.model';
import { NotificationModel } from '../modules/notifications/notification.model';
import { LessonProgressModel } from '../modules/progress/lessonProgress.model';
import { QuestionModel } from '../modules/quizzes/question.model';
import { QuizModel } from '../modules/quizzes/quiz.model';
import { QuizAttemptModel } from '../modules/quizzes/quizAttempt.model';
import { RefreshTokenModel } from '../modules/auth/refreshToken.model';
import { UserModel } from '../modules/users/user.model';
import { startStandaloneTestMongo, stopTestMongo } from './testMongo';
import {
  bearer,
  createCourseViaApi,
  createPublishedCourseWithLessons,
  enrollViaApi,
  loginAs,
} from './helpers';

/**
 * Notification integration tests against a real in-memory MongoDB
 * (standalone — no notification flow needs a transaction). Triggers
 * are verified through the real services (course workflow, enrollment,
 * quiz submission) and read back both from the database and the API.
 */

const app = createApp();

let mongoServer: MongoMemoryServer;

beforeAll(async () => {
  mongoServer = await startStandaloneTestMongo();
  await CourseModel.ensureIndexes();
  await CategoryModel.ensureIndexes();
  await CourseSectionModel.ensureIndexes();
  await LessonModel.ensureIndexes();
  await EnrollmentModel.ensureIndexes();
  await LessonProgressModel.ensureIndexes();
  await QuizModel.ensureIndexes();
  await QuestionModel.ensureIndexes();
  await QuizAttemptModel.ensureIndexes();
  await NotificationModel.ensureIndexes();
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
  await QuizModel.deleteMany({});
  await QuestionModel.deleteMany({});
  await QuizAttemptModel.deleteMany({});
  await NotificationModel.deleteMany({});
});

async function notificationsForUser(userId: string, type?: string) {
  const filter: Record<string, unknown> = { user: userId };
  if (type !== undefined) {
    filter.type = type;
  }
  return NotificationModel.find(filter).sort({ createdAt: -1 }).exec();
}

describe('course workflow notifications', () => {
  it('notifies the instructor on approve, publish and rejection (with the reason)', async () => {
    const instructor = await loginAs(app, 'instructor');
    const admin = await loginAs(app, 'admin');

    const draftId = await createCourseViaApi(app, instructor.token);
    const submit = await request(app)
      .post(`/api/v1/courses/${draftId}/submit`)
      .set(bearer(instructor.token));
    expect(submit.status).toBe(200);
    expect(await notificationsForUser(instructor.userId)).toHaveLength(0);

    const approve = await request(app)
      .post(`/api/v1/courses/${draftId}/approve`)
      .set(bearer(admin.token));
    expect(approve.status).toBe(200);
    const approved = await notificationsForUser(instructor.userId, 'course_approved');
    expect(approved).toHaveLength(1);
    expect(approved[0]?.message).toMatch(/approved/);

    const publish = await request(app)
      .post(`/api/v1/courses/${draftId}/publish`)
      .set(bearer(instructor.token));
    expect(publish.status).toBe(200);
    const published = await notificationsForUser(instructor.userId, 'course_published');
    expect(published).toHaveLength(1);

    const secondDraftId = await createCourseViaApi(app, instructor.token);
    await request(app)
      .post(`/api/v1/courses/${secondDraftId}/submit`)
      .set(bearer(instructor.token));
    const reject = await request(app)
      .post(`/api/v1/courses/${secondDraftId}/reject`)
      .set(bearer(admin.token))
      .send({ reason: 'Add learning objectives first' });
    expect(reject.status).toBe(200);
    const rejected = await notificationsForUser(instructor.userId, 'course_rejected');
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.message).toContain('Add learning objectives first');
  });
});

describe('enrollment notifications', () => {
  it('notifies the instructor about the new enrollment and confirms it to the student', async () => {
    const instructor = await loginAs(app, 'instructor');
    const admin = await loginAs(app, 'admin');
    const student = await loginAs(app, 'student');
    const { courseId } = await createPublishedCourseWithLessons(
      app,
      instructor.token,
      admin.token,
    );

    const enroll = await enrollViaApi(app, student.token, courseId);
    expect(enroll.status).toBe(201);

    const instructorNotes = await notificationsForUser(instructor.userId, 'enrollment_new');
    expect(instructorNotes).toHaveLength(1);
    expect(instructorNotes[0]?.message).toMatch(/enrolled in/);

    const studentNotes = await notificationsForUser(student.userId, 'enrollment_confirmed');
    expect(studentNotes).toHaveLength(1);
    expect(studentNotes[0]?.message).toMatch(/enrolled in/);
  });
});

describe('quiz result notifications', () => {
  async function createPublishedQuiz(
    instructorToken: string,
    courseId: string,
  ): Promise<string> {
    const quiz = await request(app)
      .post(`/api/v1/courses/${courseId}/quizzes`)
      .set(bearer(instructorToken))
      .send({ title: 'Basics Check', passingScorePercent: 70 });
    expect(quiz.status).toBe(201);
    const quizId = quiz.body.data.quiz.id as string;
    const question = await request(app)
      .post(`/api/v1/quizzes/${quizId}/questions`)
      .set(bearer(instructorToken))
      .send({
        type: 'multiple_choice',
        questionText: 'What does a component return?',
        options: [{ text: 'A UI element' }, { text: 'A database row' }],
        correctOptionIndex: 0,
        points: 1,
      });
    expect(question.status).toBe(201);
    const published = await request(app)
      .post(`/api/v1/quizzes/${quizId}/publish`)
      .set(bearer(instructorToken));
    expect(published.status).toBe(200);
    return quizId;
  }

  async function takeQuiz(
    studentToken: string,
    quizId: string,
    selectedAnswer: number,
  ): Promise<number> {
    const started = await request(app)
      .post(`/api/v1/quizzes/${quizId}/attempts`)
      .set(bearer(studentToken));
    expect(started.status).toBe(201);
    const attemptId = started.body.data.attempt.id as string;
    const questionId = started.body.data.attempt.questions[0].id as string;
    const submitted = await request(app)
      .post(`/api/v1/attempts/${attemptId}/submit`)
      .set(bearer(studentToken))
      .send({ answers: [{ questionId, selectedAnswer }] });
    expect(submitted.status).toBe(200);
    return submitted.body.data.attempt.percentage as number;
  }

  it('notifies quiz_passed on a pass and quiz_failed on a fail', async () => {
    const instructor = await loginAs(app, 'instructor');
    const admin = await loginAs(app, 'admin');
    const passer = await loginAs(app, 'student');
    const failer = await loginAs(app, 'student');
    const { courseId } = await createPublishedCourseWithLessons(
      app,
      instructor.token,
      admin.token,
    );
    const quizId = await createPublishedQuiz(instructor.token, courseId);
    expect((await enrollViaApi(app, passer.token, courseId)).status).toBe(201);
    expect((await enrollViaApi(app, failer.token, courseId)).status).toBe(201);

    expect(await takeQuiz(passer.token, quizId, 0)).toBe(100);
    const passed = await notificationsForUser(passer.userId, 'quiz_passed');
    expect(passed).toHaveLength(1);
    expect(passed[0]?.message).toContain('100%');

    expect(await takeQuiz(failer.token, quizId, 1)).toBe(0);
    const failed = await notificationsForUser(failer.userId, 'quiz_failed');
    expect(failed).toHaveLength(1);
    expect(failed[0]?.message).toContain('0%');
    expect(await notificationsForUser(failer.userId, 'quiz_passed')).toHaveLength(0);
  });
});

describe('notification reading', () => {
  it('lists newest first, counts unread, and marks read / read-all — scoped to the caller', async () => {
    const instructor = await loginAs(app, 'instructor');
    const admin = await loginAs(app, 'admin');
    const student = await loginAs(app, 'student');
    const otherStudent = await loginAs(app, 'student');
    const { courseId } = await createPublishedCourseWithLessons(
      app,
      instructor.token,
      admin.token,
    );
    expect((await enrollViaApi(app, student.token, courseId)).status).toBe(201);

    const studentList = await request(app)
      .get('/api/v1/notifications')
      .set(bearer(student.token));
    expect(studentList.status).toBe(200);
    expect(studentList.body.data.notifications).toHaveLength(1);
    expect(studentList.body.data.notifications[0].type).toBe('enrollment_confirmed');
    const notificationId = studentList.body.data.notifications[0].id as string;

    const otherList = await request(app)
      .get('/api/v1/notifications')
      .set(bearer(otherStudent.token));
    expect(otherList.body.data.notifications).toHaveLength(0);

    const unreadBefore = await request(app)
      .get('/api/v1/notifications/unread-count')
      .set(bearer(student.token));
    expect(unreadBefore.body.data.unreadCount).toBe(1);

    const otherMark = await request(app)
      .patch(`/api/v1/notifications/${notificationId}/read`)
      .set(bearer(otherStudent.token));
    expect(otherMark.status).toBe(404);

    const marked = await request(app)
      .patch(`/api/v1/notifications/${notificationId}/read`)
      .set(bearer(student.token));
    expect(marked.status).toBe(200);
    expect(marked.body.data.notification.read).toBe(true);

    const unreadAfter = await request(app)
      .get('/api/v1/notifications/unread-count')
      .set(bearer(student.token));
    expect(unreadAfter.body.data.unreadCount).toBe(0);

    const readAll = await request(app)
      .post('/api/v1/notifications/read-all')
      .set(bearer(student.token))
      .send({});
    expect(readAll.status).toBe(200);
    expect(readAll.body.data.markedReadCount).toBe(0);

    const anonymous = await request(app).get('/api/v1/notifications');
    expect(anonymous.status).toBe(401);
  });

  it('paginates the notification list', async () => {
    const instructor = await loginAs(app, 'instructor');
    const admin = await loginAs(app, 'admin');
    const student = await loginAs(app, 'student');
    const first = await createPublishedCourseWithLessons(app, instructor.token, admin.token);
    const second = await createPublishedCourseWithLessons(app, instructor.token, admin.token);
    expect((await enrollViaApi(app, student.token, first.courseId)).status).toBe(201);
    expect((await enrollViaApi(app, student.token, second.courseId)).status).toBe(201);

    const page = await request(app)
      .get('/api/v1/notifications?limit=1&page=1')
      .set(bearer(student.token));
    expect(page.status).toBe(200);
    expect(page.body.data.notifications).toHaveLength(1);
    expect(page.body.data.pagination.totalItems).toBe(2);
    expect(page.body.data.pagination.totalPages).toBe(2);
  });
});
