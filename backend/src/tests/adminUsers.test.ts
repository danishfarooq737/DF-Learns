import { promises as fsPromises } from 'node:fs';
import { join } from 'node:path';
import { Types } from 'mongoose';
import { type MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { AuditLogModel } from '../modules/audit/auditLog.model';
import { changeUserRole, changeUserStatus } from '../modules/admin/adminUsers.service';
import { CertificateModel } from '../modules/certificates/certificate.model';
import { CourseModel } from '../modules/courses/course.model';
import { CategoryModel } from '../modules/categories/category.model';
import { EnrollmentModel } from '../modules/enrollments/enrollment.model';
import { NotificationModel } from '../modules/notifications/notification.model';
import { QuizAttemptModel } from '../modules/quizzes/quizAttempt.model';
import { QuizModel } from '../modules/quizzes/quiz.model';
import { UserModel } from '../modules/users/user.model';
import { RefreshTokenModel } from '../modules/auth/refreshToken.model';
import { runSeed, SEED_ADMIN_EMAIL, SEED_PASSWORD } from '../scripts/seed';
import { resolveCertificateStorageDir } from '../services/certificates/certificateStorage';
import { startStandaloneTestMongo, stopTestMongo } from './testMongo';
import { bearer, loginAs, strongPassword } from './helpers';

/**
 * Admin user-management and audit-log integration tests against a real
 * in-memory MongoDB (standalone — no flow here needs a transaction),
 * seeded with the dev data set. Audit expectations are exact: the
 * seed itself records 6 course.approved entries (one per published
 * course); the role/suspend tests below add exactly 3 more.
 */

const app = createApp();

let mongoServer: MongoMemoryServer;
let adminToken = '';
let adminUserId = '';
let studentToken = '';
let roleTargetId = '';
let roleTargetEmail = '';
let statusTargetId = '';
let statusTargetEmail = '';

async function loginWith(email: string, password: string): Promise<{ status: number; token: string }> {
  const response = await request(app).post('/api/v1/auth/login').send({ email, password });
  return {
    status: response.status,
    token: response.body.data?.accessToken as string,
  };
}

beforeAll(async () => {
  mongoServer = await startStandaloneTestMongo();
  await UserModel.ensureIndexes();
  await CategoryModel.ensureIndexes();
  await CourseModel.ensureIndexes();
  await EnrollmentModel.ensureIndexes();
  await CertificateModel.ensureIndexes();
  await NotificationModel.ensureIndexes();
  await QuizAttemptModel.ensureIndexes();
  await QuizModel.ensureIndexes();
  await AuditLogModel.ensureIndexes();
  await RefreshTokenModel.ensureIndexes();
  const summary = await runSeed();
  expect(summary.alreadySeeded).toBe(false);

  const adminLogin = await loginWith(SEED_ADMIN_EMAIL, SEED_PASSWORD);
  expect(adminLogin.status).toBe(200);
  adminToken = adminLogin.token;
  const admin = await UserModel.findOne({ email: SEED_ADMIN_EMAIL }).exec();
  adminUserId = admin?.id as string;

  studentToken = (await loginAs(app, 'student')).token;

  const roleTarget = await loginAs(app, 'student');
  roleTargetId = roleTarget.userId;
  const roleTargetUser = await UserModel.findById(roleTargetId).exec();
  roleTargetEmail = roleTargetUser?.email as string;
  const statusTarget = await loginAs(app, 'student');
  statusTargetId = statusTarget.userId;
  const statusTargetUser = await UserModel.findById(statusTargetId).exec();
  statusTargetEmail = statusTargetUser?.email as string;
}, 300_000);

afterAll(async () => {
  const storageDir = resolveCertificateStorageDir();
  const certificates = await CertificateModel.find({}).exec();
  for (const certificate of certificates) {
    await fsPromises.rm(join(storageDir, certificate.pdfPath), { force: true });
  }
  await stopTestMongo(mongoServer);
});

describe('admin user list', () => {
  it('lists all seeded users with role counts', async () => {
    const response = await request(app)
      .get('/api/v1/admin/users?limit=50')
      .set(bearer(adminToken));
    expect(response.status).toBe(200);
    expect(response.body.data.pagination.totalItems).toBe(17);
    const roles = response.body.data.users.map((user: { role: string }) => user.role);
    expect(roles.filter((role: string) => role === 'student')).toHaveLength(13);
    expect(roles.filter((role: string) => role === 'instructor')).toHaveLength(3);
    expect(roles.filter((role: string) => role === 'admin')).toHaveLength(1);
  });

  it('filters by role and by name/email search', async () => {
    const students = await request(app)
      .get('/api/v1/admin/users?role=student')
      .set(bearer(adminToken));
    expect(students.status).toBe(200);
    expect(students.body.data.pagination.totalItems).toBe(13);

    const admins = await request(app)
      .get('/api/v1/admin/users?role=admin')
      .set(bearer(adminToken));
    expect(admins.body.data.pagination.totalItems).toBe(1);
    expect(admins.body.data.users[0].email).toBe(SEED_ADMIN_EMAIL);

    const byName = await request(app)
      .get('/api/v1/admin/users?q=danish')
      .set(bearer(adminToken));
    expect(byName.status).toBe(200);
    expect(byName.body.data.pagination.totalItems).toBe(1);
    expect(byName.body.data.users[0].email).toBe('danish@dflearn.dev');

    const byEmail = await request(app)
      .get('/api/v1/admin/users?q=dflearn.dev')
      .set(bearer(adminToken));
    expect(byEmail.body.data.pagination.totalItems).toBe(14);

    const suspended = await request(app)
      .get('/api/v1/admin/users?status=suspended')
      .set(bearer(adminToken));
    expect(suspended.body.data.pagination.totalItems).toBe(0);
  });

  it('never exposes passwordHash or tokens, and forbids students', async () => {
    const response = await request(app).get('/api/v1/admin/users').set(bearer(adminToken));
    expect(response.status).toBe(200);
    for (const user of response.body.data.users) {
      expect(user).not.toHaveProperty('passwordHash');
      expect(user).not.toHaveProperty('refreshToken');
      expect(user).toHaveProperty('email');
      expect(user).toHaveProperty('role');
      expect(user).toHaveProperty('status');
    }
    const studentResponse = await request(app)
      .get('/api/v1/admin/users')
      .set(bearer(studentToken));
    expect(studentResponse.status).toBe(403);
    const anonymousResponse = await request(app).get('/api/v1/admin/users');
    expect(anonymousResponse.status).toBe(401);
  });
});

describe('admin get user', () => {
  it('returns one safe user by id', async () => {
    const response = await request(app)
      .get(`/api/v1/admin/users/${roleTargetId}`)
      .set(bearer(adminToken));
    expect(response.status).toBe(200);
    expect(response.body.data.id).toBe(roleTargetId);
    expect(response.body.data.email).toBe(roleTargetEmail);
    expect(response.body.data).not.toHaveProperty('passwordHash');
  });

  it('404s invalid and unknown ids', async () => {
    const invalid = await request(app)
      .get('/api/v1/admin/users/not-an-object-id')
      .set(bearer(adminToken));
    expect(invalid.status).toBe(404);
    const unknown = await request(app)
      .get('/api/v1/admin/users/000000000000000000000000')
      .set(bearer(adminToken));
    expect(unknown.status).toBe(404);
  });
});

describe('admin role changes', () => {
  it('changes a student to instructor and audits it', async () => {
    const response = await request(app)
      .patch(`/api/v1/admin/users/${roleTargetId}/role`)
      .set(bearer(adminToken))
      .send({ role: 'instructor' });
    expect(response.status).toBe(200);
    expect(response.body.data.role).toBe('instructor');
    expect(response.body.data).not.toHaveProperty('passwordHash');

    const auditEntries = await AuditLogModel.find({
      action: 'user.role_changed',
      targetId: roleTargetId,
    }).exec();
    expect(auditEntries).toHaveLength(1);
    expect(auditEntries[0]?.actor.toString()).toBe(adminUserId);
    expect(auditEntries[0]?.details).toMatchObject({
      previousRole: 'student',
      newRole: 'instructor',
    });
  });

  it('rejects the same role with 409', async () => {
    const response = await request(app)
      .patch(`/api/v1/admin/users/${roleTargetId}/role`)
      .set(bearer(adminToken))
      .send({ role: 'instructor' });
    expect(response.status).toBe(409);
  });

  it('forbids an admin from changing their own role', async () => {
    const response = await request(app)
      .patch(`/api/v1/admin/users/${adminUserId}/role`)
      .set(bearer(adminToken))
      .send({ role: 'student' });
    expect(response.status).toBe(403);
    const unchanged = await UserModel.findById(adminUserId).exec();
    expect(unchanged?.role).toBe('admin');
  });

  it('forbids students from changing roles', async () => {
    const response = await request(app)
      .patch(`/api/v1/admin/users/${roleTargetId}/role`)
      .set(bearer(studentToken))
      .send({ role: 'student' });
    expect(response.status).toBe(403);
  });

  it('blocks demoting the last admin at the service level (409)', async () => {
    const fabricatedAdminId = new Types.ObjectId().toString();
    await expect(
      changeUserRole(fabricatedAdminId, adminUserId, { role: 'instructor' }),
    ).rejects.toMatchObject({ statusCode: 409 });
    const unchanged = await UserModel.findById(adminUserId).exec();
    expect(unchanged?.role).toBe('admin');
  });
});

describe('admin status changes', () => {
  it('suspends a student, blocks their login, revokes tokens, and audits it', async () => {
    const activeTokensBefore = await RefreshTokenModel.countDocuments({
      userId: new Types.ObjectId(statusTargetId),
      revokedAt: { $exists: false },
    }).exec();
    expect(activeTokensBefore).toBe(1);

    const suspendResponse = await request(app)
      .patch(`/api/v1/admin/users/${statusTargetId}/status`)
      .set(bearer(adminToken))
      .send({ status: 'suspended' });
    expect(suspendResponse.status).toBe(200);
    expect(suspendResponse.body.data.status).toBe('suspended');

    const activeTokensAfter = await RefreshTokenModel.countDocuments({
      userId: new Types.ObjectId(statusTargetId),
      revokedAt: { $exists: false },
    }).exec();
    expect(activeTokensAfter).toBe(0);

    const blockedLogin = await loginWith(statusTargetEmail, strongPassword);
    expect(blockedLogin.status).toBe(403);

    const auditEntries = await AuditLogModel.find({
      action: 'user.suspended',
      targetId: statusTargetId,
    }).exec();
    expect(auditEntries).toHaveLength(1);
    expect(auditEntries[0]?.details).toMatchObject({
      previousStatus: 'active',
      newStatus: 'suspended',
    });
  });

  it('rejects suspending an already-suspended user with 409', async () => {
    const response = await request(app)
      .patch(`/api/v1/admin/users/${statusTargetId}/status`)
      .set(bearer(adminToken))
      .send({ status: 'suspended' });
    expect(response.status).toBe(409);
  });

  it('reactivates the user and login works again', async () => {
    const reactivateResponse = await request(app)
      .patch(`/api/v1/admin/users/${statusTargetId}/status`)
      .set(bearer(adminToken))
      .send({ status: 'active' });
    expect(reactivateResponse.status).toBe(200);
    expect(reactivateResponse.body.data.status).toBe('active');

    const login = await loginWith(statusTargetEmail, strongPassword);
    expect(login.status).toBe(200);
    expect(login.token).toBeTruthy();

    const auditEntries = await AuditLogModel.find({
      action: 'user.reactivated',
      targetId: statusTargetId,
    }).exec();
    expect(auditEntries).toHaveLength(1);
  });

  it('forbids an admin from suspending themselves', async () => {
    const response = await request(app)
      .patch(`/api/v1/admin/users/${adminUserId}/status`)
      .set(bearer(adminToken))
      .send({ status: 'suspended' });
    expect(response.status).toBe(403);
    const unchanged = await UserModel.findById(adminUserId).exec();
    expect(unchanged?.status).toBe('active');
  });

  it('blocks suspending the last admin at the service level (409)', async () => {
    const fabricatedAdminId = new Types.ObjectId().toString();
    await expect(
      changeUserStatus(fabricatedAdminId, adminUserId, { status: 'suspended' }),
    ).rejects.toMatchObject({ statusCode: 409 });
    const unchanged = await UserModel.findById(adminUserId).exec();
    expect(unchanged?.status).toBe('active');
  });
});

describe('audit logs', () => {
  it('lists every recorded admin action: 6 approvals + role + suspend + reactivate', async () => {
    const response = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set(bearer(adminToken));
    expect(response.status).toBe(200);
    expect(response.body.data.pagination.totalItems).toBe(9);
    for (const entry of response.body.data.auditLogs) {
      expect(entry).toHaveProperty('actor');
      expect(entry.actor).toHaveProperty('id');
      expect(entry.actor).toHaveProperty('email');
      expect(entry).toHaveProperty('action');
      expect(entry).toHaveProperty('targetType');
      expect(entry).toHaveProperty('targetId');
      expect(entry).toHaveProperty('details');
      expect(entry).toHaveProperty('createdAt');
    }
  });

  it('filters by action and by actor', async () => {
    const approvals = await request(app)
      .get('/api/v1/admin/audit-logs?action=course.approved')
      .set(bearer(adminToken));
    expect(approvals.status).toBe(200);
    expect(approvals.body.data.pagination.totalItems).toBe(6);
    for (const entry of approvals.body.data.auditLogs) {
      expect(entry.action).toBe('course.approved');
      expect(entry.targetType).toBe('course');
      expect(entry.details.newStatus).toBe('approved');
      expect(entry.actor.id).toBe(adminUserId);
    }

    const roleChanges = await request(app)
      .get('/api/v1/admin/audit-logs?action=user.role_changed')
      .set(bearer(adminToken));
    expect(roleChanges.body.data.pagination.totalItems).toBe(1);
    expect(roleChanges.body.data.auditLogs[0].targetId).toBe(roleTargetId);

    const byActor = await request(app)
      .get(`/api/v1/admin/audit-logs?actor=${adminUserId}`)
      .set(bearer(adminToken));
    expect(byActor.body.data.pagination.totalItems).toBe(9);

    const byTarget = await request(app)
      .get(`/api/v1/admin/audit-logs?targetId=${roleTargetId}`)
      .set(bearer(adminToken));
    expect(byTarget.body.data.pagination.totalItems).toBe(1);
  });

  it('forbids students from reading audit logs', async () => {
    const studentResponse = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set(bearer(studentToken));
    expect(studentResponse.status).toBe(403);
    const anonymousResponse = await request(app).get('/api/v1/admin/audit-logs');
    expect(anonymousResponse.status).toBe(401);
  });
});
