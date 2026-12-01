import { type MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { CourseModel } from '../modules/courses/course.model';
import { EnrollmentModel } from '../modules/enrollments/enrollment.model';
import { startStandaloneTestMongo, stopTestMongo } from './testMongo';
import {
  bearer,
  completeLessonViaApi,
  createPublishedCourseWithLessons,
  enrollViaApi,
  loginAs,
} from './helpers';

/**
 * Extended analytics tests (best sellers, stuck lessons, enrollment
 * trends). The analytics routers are already mounted in app.ts, so
 * these tests run against the real app directly.
 */

const app = createApp();

let mongoServer: MongoMemoryServer;
let adminToken = '';
let instructorToken = '';
let otherInstructorToken = '';
let studentToken = '';
let secondStudentToken = '';
let popularCourseId = '';
let quietCourseId = '';
let popularLessonIds: string[] = [];

const todayKey = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  mongoServer = await startStandaloneTestMongo();
  await CourseModel.ensureIndexes();
  await EnrollmentModel.ensureIndexes();
  const admin = await loginAs(app, 'admin');
  const instructor = await loginAs(app, 'instructor');
  const otherInstructor = await loginAs(app, 'instructor');
  const student = await loginAs(app, 'student');
  const secondStudent = await loginAs(app, 'student');
  adminToken = admin.token;
  instructorToken = instructor.token;
  otherInstructorToken = otherInstructor.token;
  studentToken = student.token;
  secondStudentToken = secondStudent.token;

  const popular = await createPublishedCourseWithLessons(app, instructorToken, adminToken);
  popularCourseId = popular.courseId;
  popularLessonIds = popular.lessonIds;
  const quiet = await createPublishedCourseWithLessons(app, instructorToken, adminToken);
  quietCourseId = quiet.courseId;

  // Two students in the popular course, one in the quiet course.
  expect((await enrollViaApi(app, studentToken, popularCourseId)).status).toBe(201);
  expect((await enrollViaApi(app, secondStudentToken, popularCourseId)).status).toBe(201);
  expect((await enrollViaApi(app, studentToken, quietCourseId)).status).toBe(201);

  // Both popular-course students finish lesson 0; only one finishes
  // lesson 1; nobody finishes lesson 2 — a clean taper for stuck math.
  await completeLessonViaApi(app, studentToken, popularCourseId, popularLessonIds[0] as string);
  await completeLessonViaApi(app, secondStudentToken, popularCourseId, popularLessonIds[0] as string);
  await completeLessonViaApi(app, studentToken, popularCourseId, popularLessonIds[1] as string);
}, 300_000);

afterAll(async () => {
  await stopTestMongo(mongoServer);
});

describe('best-selling courses', () => {
  it('ranks the popular course first with exact counts', async () => {
    const response = await request(app)
      .get('/api/v1/admin/analytics/best-sellers?limit=5')
      .set(bearer(adminToken));
    expect(response.status).toBe(200);
    const bestSellers = response.body.data.bestSellers;
    expect(bestSellers).toHaveLength(2);
    expect(bestSellers[0].courseId).toBe(popularCourseId);
    expect(bestSellers[0].enrollmentCount).toBe(2);
    expect(bestSellers[1].courseId).toBe(quietCourseId);
    expect(bestSellers[1].enrollmentCount).toBe(1);
  });

  it('scopes the instructor version to the instructor’s own courses', async () => {
    const own = await request(app)
      .get('/api/v1/instructor/analytics/best-sellers?limit=5')
      .set(bearer(instructorToken));
    expect(own.status).toBe(200);
    expect(own.body.data.bestSellers).toHaveLength(2);

    const other = await request(app)
      .get('/api/v1/instructor/analytics/best-sellers?limit=5')
      .set(bearer(otherInstructorToken));
    expect(other.status).toBe(200);
    expect(other.body.data.bestSellers).toHaveLength(0);
  });

  it('forbids students from best sellers', async () => {
    const response = await request(app)
      .get('/api/v1/admin/analytics/best-sellers')
      .set(bearer(studentToken));
    expect(response.status).toBe(403);
  });
});

describe('stuck lessons', () => {
  it('orders lessons by completion rate ascending with drop-off rates', async () => {
    const response = await request(app)
      .get(`/api/v1/admin/analytics/courses/${popularCourseId}/stuck-lessons`)
      .set(bearer(adminToken));
    expect(response.status).toBe(200);
    const stuck = response.body.data;
    expect(stuck.enrollmentCount).toBe(2);
    expect(stuck.lessons).toHaveLength(3);
    expect(stuck.lessons[0]).toMatchObject({
      completionRate: 0,
      dropOffRate: 100,
      enrolledStudents: 2,
    });
    expect(stuck.lessons[1]).toMatchObject({
      completionRate: 50,
      dropOffRate: 50,
    });
    expect(stuck.lessons[2]).toMatchObject({
      completionRate: 100,
      dropOffRate: 0,
    });
  });

  it('hides another instructor’s course with a 404', async () => {
    const response = await request(app)
      .get(`/api/v1/instructor/analytics/courses/${popularCourseId}/stuck-lessons`)
      .set(bearer(otherInstructorToken));
    expect(response.status).toBe(404);
  });

  it('validates the limit bound', async () => {
    const response = await request(app)
      .get(`/api/v1/admin/analytics/courses/${popularCourseId}/stuck-lessons?limit=0`)
      .set(bearer(adminToken));
    expect(response.status).toBe(400);
  });
});

describe('enrollment trends over a date range', () => {
  it('returns per-day counts for today that sum to the real enrollments', async () => {
    const response = await request(app)
      .get(`/api/v1/admin/analytics/enrollment-trends?startDate=${todayKey}&endDate=${todayKey}`)
      .set(bearer(adminToken));
    expect(response.status).toBe(200);
    const trends = response.body.data;
    expect(trends.startDate).toBe(todayKey);
    expect(trends.endDate).toBe(todayKey);
    expect(trends.series).toHaveLength(1);
    expect(trends.series[0]).toEqual({ date: todayKey, newEnrollments: 3 });
    expect(trends.totalEnrollments).toBe(3);
  });

  it('zero-fills a past range with no enrollments', async () => {
    const response = await request(app)
      .get('/api/v1/admin/analytics/enrollment-trends?startDate=2020-01-01&endDate=2020-01-03')
      .set(bearer(adminToken));
    expect(response.status).toBe(200);
    expect(response.body.data.series).toHaveLength(3);
    expect(response.body.data.totalEnrollments).toBe(0);
    for (const day of response.body.data.series) {
      expect(day.newEnrollments).toBe(0);
    }
  });

  it('rejects a reversed range and a range over 90 days', async () => {
    const reversed = await request(app)
      .get('/api/v1/admin/analytics/enrollment-trends?startDate=2026-11-26&endDate=2026-11-01')
      .set(bearer(adminToken));
    expect(reversed.status).toBe(400);
    const tooLong = await request(app)
      .get('/api/v1/admin/analytics/enrollment-trends?startDate=2026-01-01&endDate=2026-12-31')
      .set(bearer(adminToken));
    expect(tooLong.status).toBe(400);
  });

  it('forbids students from enrollment trends', async () => {
    const response = await request(app)
      .get('/api/v1/admin/analytics/enrollment-trends')
      .set(bearer(studentToken));
    expect(response.status).toBe(403);
  });
});
