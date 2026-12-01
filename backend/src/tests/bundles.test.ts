import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import { type MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { errorHandler } from '../middleware/errorHandler';
import { adminBundleRoutes, bundleRoutes } from '../modules/bundles/bundle.routes';
import { BundleModel } from '../modules/bundles/bundle.model';
import { CourseModel } from '../modules/courses/course.model';
import { EnrollmentModel } from '../modules/enrollments/enrollment.model';
import { startStandaloneTestMongo, stopTestMongo } from './testMongo';
import {
  bearer,
  createPublishedCourseWithLessons,
  loginAs,
} from './helpers';

/**
 * Bundle integration tests. The routes are not yet mounted in app.ts
 * (the coordinator mounts them at integration), so the tests mount the
 * bundle routers on a minimal app sharing the same database and auth
 * as the real app; course setup goes through the real app.
 */

const mainApp = createApp();

function buildBundleTestApp(): Express {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/v1/bundles', bundleRoutes);
  app.use('/api/v1/admin/bundles', adminBundleRoutes);
  app.use(errorHandler);
  return app;
}

const testApp = buildBundleTestApp();

let mongoServer: MongoMemoryServer;
let adminToken = '';
let instructorToken = '';
let studentToken = '';
let firstCourseId = '';
let secondCourseId = '';
let bundleId = '';

beforeAll(async () => {
  mongoServer = await startStandaloneTestMongo();
  await CourseModel.ensureIndexes();
  await EnrollmentModel.ensureIndexes();
  await BundleModel.ensureIndexes();
  const admin = await loginAs(mainApp, 'admin');
  const instructor = await loginAs(mainApp, 'instructor');
  const student = await loginAs(mainApp, 'student');
  adminToken = admin.token;
  instructorToken = instructor.token;
  studentToken = student.token;
  const firstCourse = await createPublishedCourseWithLessons(
    mainApp,
    instructorToken,
    adminToken,
  );
  const secondCourse = await createPublishedCourseWithLessons(
    mainApp,
    instructorToken,
    adminToken,
  );
  firstCourseId = firstCourse.courseId;
  secondCourseId = secondCourse.courseId;
}, 300_000);

afterAll(async () => {
  await stopTestMongo(mongoServer);
});

describe('admin bundle CRUD', () => {
  it('creates a bundle of two courses and lists it', async () => {
    const created = await request(testApp)
      .post('/api/v1/admin/bundles')
      .set(bearer(adminToken))
      .send({
        name: 'Full-Stack Starter Pack',
        description: 'Two courses that take you from zero to a working app.',
        courses: [firstCourseId, secondCourseId],
        price: 49,
      });
    expect(created.status).toBe(201);
    bundleId = created.body.data.bundle.id as string;
    expect(created.body.data.bundle.courses).toHaveLength(2);
    expect(created.body.data.bundle.price).toBe(49);
    expect(created.body.data.bundle.enrollmentCount).toBe(0);

    const listed = await request(testApp)
      .get('/api/v1/admin/bundles')
      .set(bearer(adminToken));
    expect(listed.status).toBe(200);
    expect(listed.body.data.bundles).toHaveLength(1);
    expect(listed.body.data.bundles[0].name).toBe('Full-Stack Starter Pack');
  });

  it('rejects fewer than two courses and unknown courses', async () => {
    const tooFew = await request(testApp)
      .post('/api/v1/admin/bundles')
      .set(bearer(adminToken))
      .send({
        name: 'Too Small Bundle',
        description: 'A bundle with only one course inside it.',
        courses: [firstCourseId],
      });
    expect(tooFew.status).toBe(400);

    const unknownCourse = await request(testApp)
      .post('/api/v1/admin/bundles')
      .set(bearer(adminToken))
      .send({
        name: 'Ghost Bundle Here',
        description: 'A bundle referencing a course that does not exist.',
        courses: [firstCourseId, '000000000000000000000000'],
      });
    expect(unknownCourse.status).toBe(404);
  });

  it('forbids students from creating bundles', async () => {
    const response = await request(testApp)
      .post('/api/v1/admin/bundles')
      .set(bearer(studentToken))
      .send({
        name: 'Student Bundle Try',
        description: 'A student trying to create a bundle of courses.',
        courses: [firstCourseId, secondCourseId],
      });
    expect(response.status).toBe(403);
  });

  it('updates the bundle price and name', async () => {
    const updated = await request(testApp)
      .patch(`/api/v1/admin/bundles/${bundleId}`)
      .set(bearer(adminToken))
      .send({ name: 'Full-Stack Starter Pack v2', price: 39 });
    expect(updated.status).toBe(200);
    expect(updated.body.data.bundle.name).toBe('Full-Stack Starter Pack v2');
    expect(updated.body.data.bundle.price).toBe(39);
  });
});

describe('bundle enrollment', () => {
  it('grants access to every course in the bundle', async () => {
    const enrolled = await request(testApp)
      .post(`/api/v1/bundles/${bundleId}/enroll`)
      .set(bearer(studentToken));
    expect(enrolled.status).toBe(201);
    expect(enrolled.body.data.enrollments).toHaveLength(2);
    for (const enrollment of enrolled.body.data.enrollments) {
      expect(enrollment.status).toBe('active');
    }

    const firstEnrollment = await EnrollmentModel.findOne({
      course: firstCourseId,
    }).exec();
    expect(firstEnrollment).not.toBeNull();
    expect(firstEnrollment?.status).toBe('active');
    const secondEnrollment = await EnrollmentModel.findOne({
      course: secondCourseId,
    }).exec();
    expect(secondEnrollment).not.toBeNull();
    expect(secondEnrollment?.status).toBe('active');

    // The student can now reach lesson content through the real app.
    const lessonAccess = await request(mainApp)
      .get(`/api/v1/courses/${firstCourseId}/progress`)
      .set(bearer(studentToken));
    expect(lessonAccess.status).toBe(200);
  });

  it('rejects a second enrollment in the same bundle', async () => {
    const response = await request(testApp)
      .post(`/api/v1/bundles/${bundleId}/enroll`)
      .set(bearer(studentToken));
    expect(response.status).toBe(409);
  });

  it('shows the bundle in the student’s own bundle list', async () => {
    const response = await request(testApp)
      .get('/api/v1/bundles/my')
      .set(bearer(studentToken));
    expect(response.status).toBe(200);
    expect(response.body.data.bundles).toHaveLength(1);
    expect(response.body.data.bundles[0].id).toBe(bundleId);
  });

  it('deletes the bundle but keeps the per-course enrollments', async () => {
    const deleted = await request(testApp)
      .delete(`/api/v1/admin/bundles/${bundleId}`)
      .set(bearer(adminToken));
    expect(deleted.status).toBe(200);
    const remainingEnrollments = await EnrollmentModel.countDocuments({
      course: { $in: [firstCourseId, secondCourseId] },
    }).exec();
    expect(remainingEnrollments).toBe(2);
    const gone = await request(testApp)
      .get(`/api/v1/bundles/${bundleId}`)
      .set(bearer(adminToken));
    expect(gone.status).toBe(404);
  });
});
