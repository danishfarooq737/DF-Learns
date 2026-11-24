import { promises as fsPromises } from 'node:fs';
import { join } from 'node:path';
import { type MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CertificateModel } from '../modules/certificates/certificate.model';
import { CourseModel } from '../modules/courses/course.model';
import { CategoryModel } from '../modules/categories/category.model';
import { EnrollmentModel } from '../modules/enrollments/enrollment.model';
import { NotificationModel } from '../modules/notifications/notification.model';
import { QuizAttemptModel } from '../modules/quizzes/quizAttempt.model';
import { QuizModel } from '../modules/quizzes/quiz.model';
import { UserModel } from '../modules/users/user.model';
import { runSeed, SEED_ADMIN_EMAIL, SEED_PASSWORD } from '../scripts/seed';
import { resolveCertificateStorageDir } from '../services/certificates/certificateStorage';
import { startStandaloneTestMongo, stopTestMongo } from './testMongo';

/**
 * Seed tests: runSeed against a real in-memory MongoDB (standalone —
 * the seed uses no transactions) and verify the documented counts.
 * The seed issues real certificates, so real PDF files land in the
 * certificate storage directory; they are deleted in afterAll.
 */

let mongoServer: MongoMemoryServer;
const seededPdfPaths: string[] = [];

beforeAll(async () => {
  mongoServer = await startStandaloneTestMongo();
  await UserModel.ensureIndexes();
  await CategoryModel.ensureIndexes();
  await CourseModel.ensureIndexes();
  await EnrollmentModel.ensureIndexes();
  await CertificateModel.ensureIndexes();
  await NotificationModel.ensureIndexes();
}, 300_000);

afterAll(async () => {
  const storageDir = resolveCertificateStorageDir();
  for (const pdfPath of seededPdfPaths) {
    await fsPromises.rm(join(storageDir, pdfPath), { force: true });
  }
  await stopTestMongo(mongoServer);
});

describe('runSeed', () => {
  it('creates the documented dev data set with real certificates and attempts', async () => {
    const summary = await runSeed();
    expect(summary.alreadySeeded).toBe(false);
    expect(summary.users).toBe(14);
    expect(summary.categories).toBe(5);
    expect(summary.courses).toBe(8);
    expect(summary.publishedCourses).toBe(6);
    expect(summary.enrollments).toBe(12);
    expect(summary.completedEnrollments).toBe(3);
    expect(summary.certificates).toBe(3);
    expect(summary.quizzes).toBe(4);
    expect(summary.attempts).toBe(4);

    expect(await UserModel.countDocuments({ role: 'admin' })).toBe(1);
    expect(await UserModel.countDocuments({ role: 'instructor' })).toBe(3);
    expect(await UserModel.countDocuments({ role: 'student' })).toBe(10);
    const admin = await UserModel.findOne({ email: SEED_ADMIN_EMAIL }).exec();
    expect(admin).not.toBeNull();
    expect(admin?.emailVerified).toBe(true);

    expect(await CourseModel.countDocuments({ status: 'published' })).toBe(6);
    expect(await CourseModel.countDocuments({ status: 'draft' })).toBe(2);
    expect(await EnrollmentModel.countDocuments({ status: 'completed' })).toBe(3);
    expect(await CertificateModel.countDocuments({})).toBe(3);
    expect(await QuizModel.countDocuments({ status: 'published' })).toBe(4);
    expect(await QuizAttemptModel.countDocuments({ status: 'submitted' })).toBe(4);
    expect(await QuizAttemptModel.countDocuments({ passed: true })).toBe(2);
    expect(await QuizAttemptModel.countDocuments({ passed: false })).toBe(2);
    expect(await NotificationModel.countDocuments({})).toBeGreaterThan(0);

    // The seeded certificates are real: their PDFs exist on disk and
    // start with the PDF magic bytes.
    const certificates = await CertificateModel.find({}).exec();
    const storageDir = resolveCertificateStorageDir();
    for (const certificate of certificates) {
      seededPdfPaths.push(certificate.pdfPath);
      const pdfBytes = await fsPromises.readFile(join(storageDir, certificate.pdfPath));
      expect(pdfBytes.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pdfBytes.length).toBeGreaterThan(1000);
    }

    // The seeded password is the documented dev password.
    expect(SEED_PASSWORD).toBe('SeedPass123');
  });

  it('refuses to seed twice without --reset', async () => {
    const second = await runSeed();
    expect(second.alreadySeeded).toBe(true);
    expect(await UserModel.countDocuments({})).toBe(14);
  });

  it('reseeds cleanly with reset', async () => {
    const reseeded = await runSeed({ reset: true });
    expect(reseeded.alreadySeeded).toBe(false);
    expect(reseeded.users).toBe(14);
    expect(reseeded.certificates).toBe(3);
    const certificates = await CertificateModel.find({}).exec();
    const storageDir = resolveCertificateStorageDir();
    for (const certificate of certificates) {
      if (!seededPdfPaths.includes(certificate.pdfPath)) {
        seededPdfPaths.push(certificate.pdfPath);
      }
      const pdfBytes = await fsPromises.readFile(join(storageDir, certificate.pdfPath));
      expect(pdfBytes.subarray(0, 5).toString()).toBe('%PDF-');
    }
  });
});
