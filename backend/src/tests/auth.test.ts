import { existsSync } from 'node:fs';
import { join } from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { connectDatabase, disconnectDatabase } from '../database/connection';
import { RefreshTokenModel } from '../modules/auth/refreshToken.model';
import { UserModel } from '../modules/users/user.model';
import { unauthorizedError } from '../utils/appError';
import { hashPassword } from '../utils/password';
import { hashOpaqueToken } from '../utils/tokens';

const mockVerifyGoogleIdToken = vi.hoisted(() => vi.fn());
vi.mock('../services/google.service', () => ({
  verifyGoogleIdToken: mockVerifyGoogleIdToken,
}));

/**
 * Full auth flow tests against a real in-memory MongoDB (mongodb-memory-server).
 * No live MongoDB exists on this VM, and the egress proxy drops the
 * automatic binary download, so the tests use a locally cached mongod
 * binary when present (see backend/README.md for the download command).
 * Set MONGOMS_SYSTEM_BINARY to override the binary path.
 */

const app = createApp();

let mongoServer: MongoMemoryServer;

/**
 * Resolves the mongod binary: explicit MONGOMS_SYSTEM_BINARY wins, then the
 * documented cache location, otherwise the default download behaviour.
 */
function resolveSystemBinary(): string | undefined {
  if (process.env.MONGOMS_SYSTEM_BINARY !== undefined) {
    return process.env.MONGOMS_SYSTEM_BINARY;
  }
  const homeDirectory = process.env.HOME ?? '';
  const cachedBinaryPath = join(
    homeDirectory,
    'workspace',
    '.cache',
    'mongodb-binaries',
    'mongodb-linux-x86_64-ubuntu2404-8.2.6',
    'bin',
    'mongod',
  );
  return existsSync(cachedBinaryPath) ? cachedBinaryPath : undefined;
}

beforeAll(async () => {
  const systemBinary = resolveSystemBinary();
  mongoServer = await MongoMemoryServer.create(
    systemBinary === undefined ? {} : { binary: { systemBinary } },
  );
  await connectDatabase(mongoServer.getUri());
}, 180_000);

afterAll(async () => {
  await disconnectDatabase();
  await mongoose.disconnect();
  if (mongoServer !== undefined) {
    await mongoServer.stop();
  }
});

beforeEach(async () => {
  await UserModel.deleteMany({});
  await RefreshTokenModel.deleteMany({});
  mockVerifyGoogleIdToken.mockReset();
});

/** Reads one cookie value out of a Set-Cookie response header list. */
function extractCookie(response: request.Response, cookieName: string): string | undefined {
  const setCookieHeaders = response.headers['set-cookie'];
  if (setCookieHeaders === undefined) {
    return undefined;
  }
  const headerList = Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders];
  const matchingHeader = headerList.find((header) => header.startsWith(`${cookieName}=`));
  if (matchingHeader === undefined) {
    return undefined;
  }
  return matchingHeader.split(';')[0]?.slice(cookieName.length + 1);
}

/**
 * Builds a Cookie header carrying both session cookies from a login or
 * refresh response — the browser sends both automatically; tests must do
 * the same or the CSRF check correctly rejects the request.
 */
function sessionCookiesFrom(response: request.Response): string {
  const refreshCookie = extractCookie(response, 'df_refresh_token');
  const csrfCookie = extractCookie(response, 'df_csrf_token');
  return `df_refresh_token=${refreshCookie as string}; df_csrf_token=${csrfCookie as string}`;
}

const strongPassword = 'StrongPass1';

async function registerUser(
  email: string,
  name = 'Test Student',
): Promise<request.Response> {
  return request(app).post('/api/v1/auth/register').send({
    name,
    email,
    password: strongPassword,
    confirmPassword: strongPassword,
  });
}

async function loginUser(
  email: string,
  password: string = strongPassword,
): Promise<request.Response> {
  return request(app).post('/api/v1/auth/login').send({ email, password });
}

async function createAdminUser(email: string): Promise<void> {
  const adminUser = new UserModel({
    name: 'Admin User',
    email,
    passwordHash: await hashPassword(strongPassword),
    role: 'admin',
    emailVerified: true,
    status: 'active',
  });
  await adminUser.save();
}

/**
 * Creates a user directly in the database (bypassing the HTTP register
 * endpoint) so tests do not trip the register rate limiter — the register
 * endpoint itself is covered by its own describe block.
 */
async function createTestUser(email: string, name = 'Test Student'): Promise<void> {
  const testUser = new UserModel({
    name,
    email,
    passwordHash: await hashPassword(strongPassword),
    role: 'student',
    emailVerified: false,
    status: 'active',
  });
  await testUser.save();
}

describe('POST /api/v1/auth/register', () => {
  it('creates a student account and returns the safe user shape (no password hash)', async () => {
    const response = await registerUser('student-one@example.com');

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.email).toBe('student-one@example.com');
    expect(response.body.data.emailVerificationRequired).toBe(true);

    const storedUser = await UserModel.findOne({ email: 'student-one@example.com' }).exec();
    expect(storedUser).not.toBeNull();
    expect(storedUser?.role).toBe('student');
    expect(storedUser?.emailVerified).toBe(false);
    expect(response.text).not.toContain('passwordHash');
  });

  it('ignores a client-supplied role — the account is always a student', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Sneaky User',
        email: 'sneaky@example.com',
        password: strongPassword,
        confirmPassword: strongPassword,
        role: 'admin',
      });

    expect(response.status).toBe(201);
    const storedUser = await UserModel.findOne({ email: 'sneaky@example.com' }).exec();
    expect(storedUser?.role).toBe('student');
  });

  it('returns the same 201 response for a duplicate email (no account enumeration)', async () => {
    await registerUser('duplicate@example.com');
    const secondResponse = await registerUser('duplicate@example.com');

    expect(secondResponse.status).toBe(201);
    expect(secondResponse.body.data.emailVerificationRequired).toBe(true);
    expect(await UserModel.countDocuments({ email: 'duplicate@example.com' })).toBe(1);
  });

  it('rejects a weak password with field-level validation errors', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Weak User',
        email: 'weak@example.com',
        password: 'password',
        confirmPassword: 'password',
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.password).toBeDefined();
  });

  it('rejects mismatched password confirmation', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Mismatch User',
        email: 'mismatch@example.com',
        password: strongPassword,
        confirmPassword: 'DifferentPass1',
      });

    expect(response.status).toBe(400);
    expect(response.body.error.details.confirmPassword).toBeDefined();
  });

  it('rejects an invalid email address', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Bad Email',
        email: 'not-an-email',
        password: strongPassword,
        confirmPassword: strongPassword,
      });

    expect(response.status).toBe(400);
    expect(response.body.error.details.email).toBeDefined();
  });
});

describe('POST /api/v1/auth/login', () => {
  it('logs in, returns an access token and sets HttpOnly refresh + CSRF cookies', async () => {
    await registerUser('login-one@example.com');
    const response = await loginUser('login-one@example.com');

    expect(response.status).toBe(200);
    expect(response.body.data.accessToken).toBeDefined();
    expect(response.body.data.csrfToken).toBeDefined();
    expect(response.body.data.user.email).toBe('login-one@example.com');
    expect(response.body.data.user.role).toBe('student');

    const refreshCookie = extractCookie(response, 'df_refresh_token');
    const csrfCookie = extractCookie(response, 'df_csrf_token');
    expect(refreshCookie).toBeDefined();
    expect(csrfCookie).toBeDefined();
    const setCookieHeaders = response.headers['set-cookie'];
    const cookieHeaderText = Array.isArray(setCookieHeaders)
      ? setCookieHeaders.join(';')
      : (setCookieHeaders ?? '');
    expect(cookieHeaderText).toContain('HttpOnly');
  });

  it('returns the same generic 401 for an unknown email and for a wrong password', async () => {
    await createTestUser('login-two@example.com');

    const unknownEmailResponse = await loginUser('nobody@example.com');
    expect(unknownEmailResponse.status).toBe(401);
    expect(unknownEmailResponse.body.error.message).toBe('Invalid email or password');

    const wrongPasswordResponse = await loginUser('login-two@example.com', 'WrongPass1');
    expect(wrongPasswordResponse.status).toBe(401);
    expect(wrongPasswordResponse.body.error.message).toBe('Invalid email or password');
  });

  it('denies a suspended account with 403', async () => {
    await createTestUser('suspended@example.com');
    await UserModel.updateOne(
      { email: 'suspended@example.com' },
      { $set: { status: 'suspended' } },
    ).exec();

    const response = await loginUser('suspended@example.com');
    expect(response.status).toBe(403);
  });

  it('rate limits after 5 failed attempts for the same email', async () => {
    const rateLimitedEmail = 'rate-limited@example.com';
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const attemptResponse = await loginUser(rateLimitedEmail, 'WrongPass1');
      expect(attemptResponse.status).toBe(401);
    }
    const blockedResponse = await loginUser(rateLimitedEmail, 'WrongPass1');
    expect(blockedResponse.status).toBe(429);
    expect(blockedResponse.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('GET /api/v1/auth/me', () => {
  it('returns 401 without a token and 401 for a forged token', async () => {
    const anonymousResponse = await request(app).get('/api/v1/auth/me');
    expect(anonymousResponse.status).toBe(401);

    const forgedResponse = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer this-is-not-a-real-token');
    expect(forgedResponse.status).toBe(401);
  });

  it('returns the safe user for a valid access token', async () => {
    await createTestUser('me-user@example.com');
    const loginResponse = await loginUser('me-user@example.com');
    const accessToken = loginResponse.body.data.accessToken as string;

    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.user.email).toBe('me-user@example.com');
    expect(response.body.data.user).not.toHaveProperty('passwordHash');
  });
});

describe('refresh token rotation', () => {
  it('rotates the refresh token and reusing the old token revokes the whole family', async () => {
    await createTestUser('rotation@example.com');
    const loginResponse = await loginUser('rotation@example.com');
    const loginRefreshCookie = extractCookie(loginResponse, 'df_refresh_token');
    const loginCsrfToken = loginResponse.body.data.csrfToken as string;
    expect(loginRefreshCookie).toBeDefined();

    const refreshResponse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', sessionCookiesFrom(loginResponse))
      .set('x-csrf-token', loginCsrfToken);
    expect(refreshResponse.status).toBe(200);
    const newRefreshCookie = extractCookie(refreshResponse, 'df_refresh_token');
    const newCsrfToken = refreshResponse.body.data.csrfToken as string;
    expect(newRefreshCookie).toBeDefined();
    expect(newRefreshCookie).not.toBe(loginRefreshCookie);

    // Reusing the old (already rotated) refresh token proves theft: 401...
    const reuseResponse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', sessionCookiesFrom(loginResponse))
      .set('x-csrf-token', loginCsrfToken);
    expect(reuseResponse.status).toBe(401);

    // ...and the whole family is now revoked, so even the newest token fails.
    const familyRevokedResponse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', sessionCookiesFrom(refreshResponse))
      .set('x-csrf-token', newCsrfToken);
    expect(familyRevokedResponse.status).toBe(401);
  });

  it('rejects refresh requests without a matching CSRF token', async () => {
    await createTestUser('csrf@example.com');
    const loginResponse = await loginUser('csrf@example.com');

    const noHeaderResponse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', sessionCookiesFrom(loginResponse));
    expect(noHeaderResponse.status).toBe(403);

    const wrongHeaderResponse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', sessionCookiesFrom(loginResponse))
      .set('x-csrf-token', 'wrong-csrf-token');
    expect(wrongHeaderResponse.status).toBe(403);
  });

  it('logout revokes the refresh token — a later refresh fails', async () => {
    await createTestUser('logout@example.com');
    const loginResponse = await loginUser('logout@example.com');
    const loginCsrfToken = loginResponse.body.data.csrfToken as string;

    const logoutResponse = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', sessionCookiesFrom(loginResponse))
      .set('x-csrf-token', loginCsrfToken);
    expect(logoutResponse.status).toBe(200);

    const refreshAfterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', sessionCookiesFrom(loginResponse))
      .set('x-csrf-token', loginCsrfToken);
    expect(refreshAfterLogout.status).toBe(401);
  });
});

describe('email verification', () => {
  it('verifies an email with a valid token and rejects an invalid one', async () => {
    await createTestUser('verify@example.com');
    const storedUser = await UserModel.findOne({ email: 'verify@example.com' }).exec();
    expect(storedUser).not.toBeNull();
    if (storedUser === null) {
      throw new Error('Test setup failed — user was not created');
    }
    storedUser.emailVerificationTokenHash = hashOpaqueToken('verification-token-123');
    storedUser.emailVerificationExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await storedUser.save();

    const invalidResponse = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: 'wrong-token' });
    expect(invalidResponse.status).toBe(400);

    const validResponse = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: 'verification-token-123' });
    expect(validResponse.status).toBe(200);
    expect(validResponse.body.data.user.emailVerified).toBe(true);
  });

  it('rejects an expired verification token', async () => {
    await createTestUser('verify-expired@example.com');
    const storedUser = await UserModel.findOne({ email: 'verify-expired@example.com' }).exec();
    if (storedUser === null) {
      throw new Error('Test setup failed — user was not created');
    }
    storedUser.emailVerificationTokenHash = hashOpaqueToken('expired-token');
    storedUser.emailVerificationExpiresAt = new Date(Date.now() - 1000);
    await storedUser.save();

    const response = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: 'expired-token' });
    expect(response.status).toBe(400);
  });

  it('resend-verification returns the same message for known and unknown emails', async () => {
    await createTestUser('resend@example.com');
    const knownResponse = await request(app)
      .post('/api/v1/auth/resend-verification')
      .send({ email: 'resend@example.com' });
    expect(knownResponse.status).toBe(200);

    const unknownResponse = await request(app)
      .post('/api/v1/auth/resend-verification')
      .send({ email: 'unknown@example.com' });
    expect(unknownResponse.status).toBe(200);
    expect(unknownResponse.body.data.message).toBe(knownResponse.body.data.message);
  });
});

describe('password reset', () => {
  it('forgot-password returns the same generic message for known and unknown emails', async () => {
    await createTestUser('forgot@example.com');
    const knownResponse = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'forgot@example.com' });
    expect(knownResponse.status).toBe(200);

    const unknownResponse = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'unknown@example.com' });
    expect(unknownResponse.status).toBe(200);
    expect(unknownResponse.body.data.message).toBe(knownResponse.body.data.message);
  });

  it('resets the password with a valid token, revokes sessions, and the new password works', async () => {
    await createTestUser('reset@example.com');
    const loginResponse = await loginUser('reset@example.com');
    const loginCsrfToken = loginResponse.body.data.csrfToken as string;

    const storedUser = await UserModel.findOne({ email: 'reset@example.com' }).exec();
    if (storedUser === null) {
      throw new Error('Test setup failed — user was not created');
    }
    storedUser.passwordResetTokenHash = hashOpaqueToken('reset-token-123');
    storedUser.passwordResetExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await storedUser.save();

    const resetResponse = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({
        token: 'reset-token-123',
        password: 'NewStrongPass1',
        confirmPassword: 'NewStrongPass1',
      });
    expect(resetResponse.status).toBe(200);

    // The token is single-use: a second attempt fails.
    const reuseResponse = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({
        token: 'reset-token-123',
        password: 'AnotherPass1',
        confirmPassword: 'AnotherPass1',
      });
    expect(reuseResponse.status).toBe(400);

    // Old sessions are revoked: refresh with the pre-reset token fails.
    const refreshAfterReset = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', sessionCookiesFrom(loginResponse))
      .set('x-csrf-token', loginCsrfToken);
    expect(refreshAfterReset.status).toBe(401);

    // The new password works, the old one does not.
    expect((await loginUser('reset@example.com', 'NewStrongPass1')).status).toBe(200);
    expect((await loginUser('reset@example.com')).status).toBe(401);
  });
});

describe('change password', () => {
  it('rejects a wrong current password and revokes other sessions on success', async () => {
    await createTestUser('change@example.com');
    const firstLogin = await loginUser('change@example.com');
    const firstCsrfToken = firstLogin.body.data.csrfToken as string;
    const firstAccessToken = firstLogin.body.data.accessToken as string;

    // A second session (second device) that must die on password change.
    const secondLogin = await loginUser('change@example.com');
    const secondCsrfToken = secondLogin.body.data.csrfToken as string;

    const wrongCurrentResponse = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${firstAccessToken}`)
      .set('Cookie', sessionCookiesFrom(firstLogin))
      .send({
        currentPassword: 'WrongPass1',
        password: 'NewStrongPass1',
        confirmPassword: 'NewStrongPass1',
      });
    expect(wrongCurrentResponse.status).toBe(401);

    const changeResponse = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${firstAccessToken}`)
      .set('Cookie', sessionCookiesFrom(firstLogin))
      .send({
        currentPassword: strongPassword,
        password: 'NewStrongPass1',
        confirmPassword: 'NewStrongPass1',
      });
    expect(changeResponse.status).toBe(200);

    // The current session still refreshes...
    const currentSessionRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', sessionCookiesFrom(firstLogin))
      .set('x-csrf-token', firstCsrfToken);
    expect(currentSessionRefresh.status).toBe(200);

    // ...but the other session is revoked.
    const otherSessionRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', sessionCookiesFrom(secondLogin))
      .set('x-csrf-token', secondCsrfToken);
    expect(otherSessionRefresh.status).toBe(401);
  });
});

describe('RBAC — GET /api/v1/admin/ping', () => {
  it('returns 401 anonymously, 403 for a student, and 200 for an admin', async () => {
    const anonymousResponse = await request(app).get('/api/v1/admin/ping');
    expect(anonymousResponse.status).toBe(401);

    await createTestUser('student-role@example.com');
    const studentLogin = await loginUser('student-role@example.com');
    const studentAccessToken = studentLogin.body.data.accessToken as string;
    const studentResponse = await request(app)
      .get('/api/v1/admin/ping')
      .set('Authorization', `Bearer ${studentAccessToken}`);
    expect(studentResponse.status).toBe(403);

    await createAdminUser('admin-user@example.com');
    const adminLogin = await loginUser('admin-user@example.com');
    const adminAccessToken = adminLogin.body.data.accessToken as string;
    const adminResponse = await request(app)
      .get('/api/v1/admin/ping')
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(adminResponse.status).toBe(200);
    expect(adminResponse.body.data.message).toBe('Admin access confirmed');
  });
});

/**
 * Sprint 9 — token endpoints are rate-limited (10/hour per IP per
 * endpoint). This block runs LAST in the file: the earlier tests already
 * made 3 verify-email calls and 2 reset-password calls against this
 * file's app instance, so the 429s land on deterministic call numbers
 * (verify-email: 7 more allowed, then 429; reset-password: 8 more
 * allowed, then 429). Nothing after this block uses either endpoint.
 */
describe('token endpoint rate limits (Sprint 9)', () => {
  it('429s verify-email after 10 attempts in the hour', async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 9; attempt += 1) {
      const response = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ token: 'wrong-token' });
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 7)).toEqual([400, 400, 400, 400, 400, 400, 400]);
    expect(statuses[7]).toBe(429);
    expect(statuses[8]).toBe(429);
  });

  it('429s reset-password after 10 attempts in the hour', async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({
          token: 'wrong-token',
          password: 'NewStrongPass1',
          confirmPassword: 'NewStrongPass1',
        });
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 8)).toEqual([400, 400, 400, 400, 400, 400, 400, 400]);
    expect(statuses[8]).toBe(429);
    expect(statuses[9]).toBe(429);
  });
});

describe('POST /api/v1/auth/google', () => {
  const googleProfile = {
    googleId: 'google-user-123',
    email: 'google-user@example.com',
    name: 'Google User',
    picture: undefined,
  };

  it('creates a verified student account for a new Google user and sets session cookies', async () => {
    mockVerifyGoogleIdToken.mockResolvedValue(googleProfile);

    const response = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'valid-google-id-token' });

    expect(response.status).toBe(200);
    expect(response.body.data.accessToken).toBeDefined();
    expect(response.body.data.csrfToken).toBeDefined();
    expect(response.body.data.user.email).toBe('google-user@example.com');
    expect(response.body.data.user.emailVerified).toBe(true);
    expect(response.body.data.user.role).toBe('student');
    expect(extractCookie(response, 'df_refresh_token')).toBeDefined();
    expect(extractCookie(response, 'df_csrf_token')).toBeDefined();

    const savedUser = await UserModel.findOne({ email: 'google-user@example.com' }).exec();
    expect(savedUser).not.toBeNull();
    expect(savedUser?.googleId).toBe('google-user-123');
    expect(savedUser?.emailVerified).toBe(true);
  });

  it('links the Google account to an existing password account with the same email', async () => {
    await createTestUser('google-user@example.com');
    mockVerifyGoogleIdToken.mockResolvedValue(googleProfile);

    const response = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'valid-google-id-token' });

    expect(response.status).toBe(200);
    const savedUser = await UserModel.findOne({ email: 'google-user@example.com' }).exec();
    expect(savedUser?.googleId).toBe('google-user-123');
    expect(savedUser?.emailVerified).toBe(true);
  });

  it('returns 401 when Google rejects the ID token', async () => {
    mockVerifyGoogleIdToken.mockRejectedValue(
      unauthorizedError('Google sign-in failed. Please try again.'),
    );

    const response = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'invalid-token' });

    expect(response.status).toBe(401);
  });

  it('returns 400 when the ID token is missing', async () => {
    const response = await request(app).post('/api/v1/auth/google').send({});
    expect(response.status).toBe(400);
  });

  it('denies a suspended Google account with 403', async () => {
    await createTestUser('google-user@example.com');
    await UserModel.updateOne(
      { email: 'google-user@example.com' },
      { $set: { status: 'suspended', googleId: 'google-user-123' } },
    ).exec();
    mockVerifyGoogleIdToken.mockResolvedValue(googleProfile);

    const response = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'valid-google-id-token' });

    expect(response.status).toBe(403);
  });
});
