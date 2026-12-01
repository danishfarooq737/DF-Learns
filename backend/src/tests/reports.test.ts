import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import { type MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { errorHandler } from '../middleware/errorHandler';
import { adminReportRoutes } from '../modules/reports/report.routes';
import { escapeCsvCell } from '../modules/reports/report.service';
import { CourseModel } from '../modules/courses/course.model';
import { EnrollmentModel } from '../modules/enrollments/enrollment.model';
import { UserModel } from '../modules/users/user.model';
import { hashPassword } from '../utils/password';
import { startStandaloneTestMongo, stopTestMongo } from './testMongo';
import {
  bearer,
  createPublishedCourseWithLessons,
  enrollViaApi,
  loginAs,
} from './helpers';

/**
 * CSV report tests. The routes are not yet mounted in app.ts (the
 * coordinator mounts them at integration), so the tests mount the
 * report router on a minimal app sharing the same database and auth
 * as the real app; enrollments are created through the real app.
 */

const mainApp = createApp();

function buildReportTestApp(): Express {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/v1/admin/reports', adminReportRoutes);
  app.use(errorHandler);
  return app;
}

const testApp = buildReportTestApp();

let mongoServer: MongoMemoryServer;
let adminToken = '';
let studentToken = '';
let courseId = '';
let courseTitle = '';

const todayKey = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  mongoServer = await startStandaloneTestMongo();
  await UserModel.ensureIndexes();
  await CourseModel.ensureIndexes();
  await EnrollmentModel.ensureIndexes();
  const admin = await loginAs(mainApp, 'admin');
  const instructor = await loginAs(mainApp, 'instructor');
  const student = await loginAs(mainApp, 'student');
  adminToken = admin.token;
  studentToken = student.token;

  // A user whose name exercises CSV escaping: comma + quote + newline.
  const trickyUser = new UserModel({
    name: 'Doe, "John"\nJr.',
    email: 'tricky@example.com',
    passwordHash: await hashPassword('StrongPass1'),
    role: 'student',
    emailVerified: true,
  });
  await trickyUser.save();

  const course = await createPublishedCourseWithLessons(
    mainApp,
    instructor.token,
    adminToken,
  );
  courseId = course.courseId;
  const courseDocument = await CourseModel.findById(courseId).exec();
  courseTitle = courseDocument?.title as string;
  expect((await enrollViaApi(mainApp, studentToken, courseId)).status).toBe(201);
}, 300_000);

afterAll(async () => {
  await stopTestMongo(mongoServer);
});

describe('CSV escaping', () => {
  it('quotes fields with commas, quotes and newlines', () => {
    expect(escapeCsvCell('plain')).toBe('plain');
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell('line one\nline two')).toBe('"line one\nline two"');
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(42)).toBe('42');
  });
});

describe('admin report downloads', () => {
  it('downloads the users CSV with headers and the tricky name escaped', async () => {
    const response = await request(testApp)
      .get('/api/v1/admin/reports/users')
      .set(bearer(adminToken));
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/text\/csv/);
    expect(response.headers['content-disposition']).toBe(
      `attachment; filename="df-learn-users-${todayKey}.csv"`,
    );
    const csv = response.text;
    expect(csv.split('\r\n')[0]).toBe('id,name,email,role,createdAt');
    expect(csv).toContain('tricky@example.com');
    expect(csv).toContain('"Doe, ""John""\nJr."');
  });

  it('downloads the enrollments CSV with progress columns', async () => {
    const response = await request(testApp)
      .get('/api/v1/admin/reports/enrollments')
      .set(bearer(adminToken));
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/text\/csv/);
    expect(response.headers['content-disposition']).toBe(
      `attachment; filename="df-learn-enrollments-${todayKey}.csv"`,
    );
    const csv = response.text;
    expect(csv.split('\r\n')[0]).toBe(
      'id,studentName,studentEmail,courseTitle,status,progressPercentage,completedLessons,totalLessons,enrolledAt,createdAt,updatedAt',
    );
    expect(csv).toContain(courseTitle);
    expect(csv).toContain(',active,0,0,3,');
  });

  it('downloads the courses CSV with the real enrollment count', async () => {
    const response = await request(testApp)
      .get('/api/v1/admin/reports/courses')
      .set(bearer(adminToken));
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/text\/csv/);
    expect(response.headers['content-disposition']).toBe(
      `attachment; filename="df-learn-courses-${todayKey}.csv"`,
    );
    const csv = response.text;
    expect(csv.split('\r\n')[0]).toBe(
      'id,title,instructorName,instructorEmail,enrollments,status,price,createdAt',
    );
    expect(csv).toContain(courseTitle);
    expect(csv).toContain(',1,published,');
  });

  it('forbids students and anonymous users from every report', async () => {
    for (const reportType of ['users', 'enrollments', 'courses']) {
      const studentResponse = await request(testApp)
        .get(`/api/v1/admin/reports/${reportType}`)
        .set(bearer(studentToken));
      expect(studentResponse.status).toBe(403);
      const anonymousResponse = await request(testApp).get(
        `/api/v1/admin/reports/${reportType}`,
      );
      expect(anonymousResponse.status).toBe(401);
    }
  });
});
