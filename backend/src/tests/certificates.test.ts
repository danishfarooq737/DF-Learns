import { promises as fsPromises } from 'node:fs';
import { join } from 'node:path';
import { type MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { CategoryModel } from '../modules/categories/category.model';
import { CertificateModel } from '../modules/certificates/certificate.model';
import { CourseModel } from '../modules/courses/course.model';
import { LessonModel } from '../modules/curriculum/lesson.model';
import { CourseSectionModel } from '../modules/curriculum/section.model';
import { EnrollmentModel } from '../modules/enrollments/enrollment.model';
import { NotificationModel } from '../modules/notifications/notification.model';
import { LessonProgressModel } from '../modules/progress/lessonProgress.model';
import { RefreshTokenModel } from '../modules/auth/refreshToken.model';
import { UserModel } from '../modules/users/user.model';
import { resolveCertificateStorageDir } from '../services/certificates/certificateStorage';
import {
  readCertificatePdf,
  saveCertificatePdf,
} from '../services/certificates/certificateStorage';
import { startStandaloneTestMongo, stopTestMongo } from './testMongo';
import {
  bearer,
  completeLessonViaApi,
  createPublishedCourseWithLessons,
  enrollViaApi,
  loginAs,
} from './helpers';

/**
 * Certificate integration tests against a real in-memory MongoDB
 * (standalone — no certificate flow needs a transaction). PDFs are
 * real files written to the certificate storage directory and deleted
 * in afterAll, so no test artefact is left behind.
 */

const app = createApp();

let mongoServer: MongoMemoryServer;
const createdPdfPaths: string[] = [];

beforeAll(async () => {
  mongoServer = await startStandaloneTestMongo();
  await CourseModel.ensureIndexes();
  await CategoryModel.ensureIndexes();
  await CourseSectionModel.ensureIndexes();
  await LessonModel.ensureIndexes();
  await EnrollmentModel.ensureIndexes();
  await LessonProgressModel.ensureIndexes();
  await CertificateModel.ensureIndexes();
  await NotificationModel.ensureIndexes();
}, 300_000);

afterAll(async () => {
  await stopTestMongo(mongoServer);
  const storageDir = resolveCertificateStorageDir();
  for (const pdfPath of createdPdfPaths) {
    await fsPromises.rm(join(storageDir, pdfPath), { force: true });
  }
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
  await CertificateModel.deleteMany({});
  await NotificationModel.deleteMany({});
});

async function listMyCertificates(token: string): Promise<request.Response> {
  return request(app).get('/api/v1/certificates/my').set(bearer(token));
}

describe('certificate issuance', () => {
  it('issues no certificate before completion, then exactly one on completion', async () => {
    const instructor = await loginAs(app, 'instructor');
    const admin = await loginAs(app, 'admin');
    const student = await loginAs(app, 'student');
    const { courseId, lessonIds } = await createPublishedCourseWithLessons(
      app,
      instructor.token,
      admin.token,
    );
    expect((await enrollViaApi(app, student.token, courseId)).status).toBe(201);

    const before = await listMyCertificates(student.token);
    expect(before.status).toBe(200);
    expect(before.body.data.certificates).toHaveLength(0);

    await completeLessonViaApi(app, student.token, courseId, lessonIds[0] as string);
    const partial = await listMyCertificates(student.token);
    expect(partial.body.data.certificates).toHaveLength(0);

    await completeLessonViaApi(app, student.token, courseId, lessonIds[1] as string);
    await completeLessonViaApi(app, student.token, courseId, lessonIds[2] as string);

    const after = await listMyCertificates(student.token);
    expect(after.status).toBe(200);
    expect(after.body.data.certificates).toHaveLength(1);
    const certificate = after.body.data.certificates[0] as {
      certificateId: string;
      student: { name: string };
      course: { title: string };
      verificationUrl: string;
    };
    expect(certificate.certificateId).toMatch(/^DFL-[A-Z2-9]{8}$/);
    expect(certificate.course.title).toBe('Learn TypeScript');
    expect(certificate.verificationUrl).toContain(
      `/certificates/verify/${certificate.certificateId}`,
    );

    const stored = await CertificateModel.findOne({}).exec();
    expect(stored).not.toBeNull();
    expect(stored?.pdfPath).toBe(`${certificate.certificateId}.pdf`);
    if (stored !== null) {
      createdPdfPaths.push(stored.pdfPath);
    }

    const issuedNotification = await NotificationModel.findOne({
      user: student.userId,
      type: 'certificate_issued',
    }).exec();
    expect(issuedNotification).not.toBeNull();
    expect(issuedNotification?.message).toMatch(/Learn TypeScript/);
  });

  it('never issues a second certificate for the same enrollment', async () => {
    const instructor = await loginAs(app, 'instructor');
    const admin = await loginAs(app, 'admin');
    const student = await loginAs(app, 'student');
    const { courseId, lessonIds } = await createPublishedCourseWithLessons(
      app,
      instructor.token,
      admin.token,
    );
    expect((await enrollViaApi(app, student.token, courseId)).status).toBe(201);
    for (const lessonId of lessonIds) {
      await completeLessonViaApi(app, student.token, courseId, lessonId);
    }

    const first = await listMyCertificates(student.token);
    expect(first.body.data.certificates).toHaveLength(1);
    const certificateId = first.body.data.certificates[0].certificateId as string;
    const stored = await CertificateModel.findOne({}).exec();
    if (stored !== null) {
      createdPdfPaths.push(stored.pdfPath);
    }

    // Un-complete one lesson, then complete it again: the enrollment
    // flips back to completed, but the certificate must stay singular.
    const reopened = await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${lessonIds[0] as string}/progress`)
      .set(bearer(student.token))
      .send({ status: 'in_progress' });
    expect(reopened.status).toBe(200);
    await completeLessonViaApi(app, student.token, courseId, lessonIds[0] as string);

    const second = await listMyCertificates(student.token);
    expect(second.body.data.certificates).toHaveLength(1);
    expect(second.body.data.certificates[0].certificateId).toBe(certificateId);
    expect(await CertificateModel.countDocuments({})).toBe(1);
  });
});

describe('certificate download and verification', () => {
  async function completedCertificate(): Promise<{
    certificateId: string;
    studentToken: string;
    courseId: string;
  }> {
    const instructor = await loginAs(app, 'instructor');
    const admin = await loginAs(app, 'admin');
    const student = await loginAs(app, 'student');
    const { courseId, lessonIds } = await createPublishedCourseWithLessons(
      app,
      instructor.token,
      admin.token,
    );
    expect((await enrollViaApi(app, student.token, courseId)).status).toBe(201);
    for (const lessonId of lessonIds) {
      await completeLessonViaApi(app, student.token, courseId, lessonId);
    }
    const list = await listMyCertificates(student.token);
    const certificateId = list.body.data.certificates[0].certificateId as string;
    const stored = await CertificateModel.findOne({}).exec();
    if (stored !== null) {
      createdPdfPaths.push(stored.pdfPath);
    }
    return { certificateId, studentToken: student.token, courseId };
  }

  it('downloads a real PDF for the owner and 404s for strangers', async () => {
    const { certificateId, studentToken } = await completedCertificate();
    const outsider = await loginAs(app, 'student');
    const admin = await loginAs(app, 'admin');

    const download = await request(app)
      .get(`/api/v1/certificates/${certificateId}/download`)
      .set(bearer(studentToken))
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
        });
        response.on('end', () => {
          callback(null, Buffer.concat(chunks));
        });
      });
    expect(download.status).toBe(200);
    expect(download.headers['content-type'] as string).toMatch(/application\/pdf/);
    expect((download.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    expect((download.body as Buffer).length).toBeGreaterThan(1000);

    const stranger = await request(app)
      .get(`/api/v1/certificates/${certificateId}/download`)
      .set(bearer(outsider.token));
    expect(stranger.status).toBe(404);

    const adminDownload = await request(app)
      .get(`/api/v1/certificates/${certificateId}/download`)
      .set(bearer(admin.token))
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
        });
        response.on('end', () => {
          callback(null, Buffer.concat(chunks));
        });
      });
    expect(adminDownload.status).toBe(200);

    const anonymous = await request(app).get(
      `/api/v1/certificates/${certificateId}/download`,
    );
    expect(anonymous.status).toBe(401);
  });

  it('verifies publicly for a real id and 404s for a bogus id', async () => {
    const { certificateId } = await completedCertificate();

    const valid = await request(app).get(`/api/v1/certificates/verify/${certificateId}`);
    expect(valid.status).toBe(200);
    expect(valid.body.data.verification.valid).toBe(true);
    expect(valid.body.data.verification.certificateId).toBe(certificateId);
    expect(valid.body.data.verification.courseTitle).toBe('Learn TypeScript');
    expect(valid.body.data.verification.studentName).toBeDefined();

    const bogus = await request(app).get('/api/v1/certificates/verify/DFL-XXXXXXXX');
    expect(bogus.status).toBe(404);
    expect(bogus.body.error.code).toBe('NOT_FOUND');
  });

  it('lets the owner read their certificate and hides it from strangers', async () => {
    const { certificateId, studentToken } = await completedCertificate();
    const outsider = await loginAs(app, 'student');

    const own = await request(app)
      .get(`/api/v1/certificates/${certificateId}`)
      .set(bearer(studentToken));
    expect(own.status).toBe(200);
    expect(own.body.data.certificate.certificateId).toBe(certificateId);

    const stranger = await request(app)
      .get(`/api/v1/certificates/${certificateId}`)
      .set(bearer(outsider.token));
    expect(stranger.status).toBe(404);
  });
});

describe('certificate id validation (Sprint 9)', () => {
  it('rejects malformed certificate ids with 400 on every id route', async () => {
    const student = await loginAs(app, 'student');
    const malformedIds = ['DFL-123', 'DFL-00000000', 'not-an-id', 'DFL-ABCDEFGH1'];

    for (const malformedId of malformedIds) {
      const verified = await request(app).get(
        `/api/v1/certificates/verify/${malformedId}`,
      );
      expect(verified.status).toBe(400);
      expect(verified.body.error.code).toBe('VALIDATION_ERROR');

      const read = await request(app)
        .get(`/api/v1/certificates/${malformedId}`)
        .set(bearer(student.token));
      expect(read.status).toBe(400);

      const download = await request(app)
        .get(`/api/v1/certificates/${malformedId}/download`)
        .set(bearer(student.token));
      expect(download.status).toBe(400);
    }
  });

  it('never reads a stored path that escapes the certificate directory', async () => {
    await expect(readCertificatePdf('../outside.pdf')).rejects.toThrow(
      'escapes the storage directory',
    );
    await expect(readCertificatePdf('../../etc/passwd')).rejects.toThrow(
      'escapes the storage directory',
    );
    const storageDir = resolveCertificateStorageDir();
    const savedName = await saveCertificatePdf(
      'DFL-TEST1234',
      Buffer.from('%PDF-1.4 test'),
    );
    createdPdfPaths.push(savedName);
    const bytes = await readCertificatePdf(savedName);
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(join(storageDir, savedName)).toContain('certificates');
  });
});
