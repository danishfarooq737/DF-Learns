import {
  buildPasswordResetEmail,
  buildVerificationEmail,
  getEmailProvider,
} from '../../services/email.service';
import { verifyGoogleIdToken } from '../../services/google.service';
import { hashPassword, verifyPassword } from '../../utils/password';
import {
  EMAIL_VERIFICATION_TTL_MS,
  PASSWORD_RESET_TTL_MS,
  generateOpaqueToken,
  hashOpaqueToken,
  signAccessToken,
} from '../../utils/tokens';
import {
  badRequestError,
  forbiddenError,
  unauthorizedError,
} from '../../utils/appError';
import { logger } from '../../utils/logger';
import {
  createUser,
  findUserByEmail,
  findUserByEmailWithPassword,
  findUserByGoogleId,
  findUserById,
  findUserByIdWithPassword,
  findUserByPasswordResetTokenHash,
  findUserByVerificationTokenHash,
  saveUser,
} from '../users/user.repository';
import { toSafeUser, type SafeUser, type UserDocument } from '../users/user.model';
import {
  createRefreshToken,
  createTokenFamilyId,
  findRefreshTokenByHash,
  revokeAllRefreshTokensForUser,
  revokeAllRefreshTokensForUserExcept,
  revokeRefreshToken,
  revokeRefreshTokenFamily,
} from './refreshToken.repository';
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  GoogleSignInInput,
  LoginInput,
  RegisterInput,
  ResendVerificationInput,
  ResetPasswordInput,
  UpdateProfileInput,
} from './auth.validators';

export interface SessionTokens {
  accessToken: string;
  csrfToken: string;
  refreshToken: string;
  user: SafeUser;
}

export interface RegistrationResult {
  email: string;
  emailVerificationRequired: boolean;
}

/** The same response whether the email is new or already registered. */
const GENERIC_REGISTRATION_MESSAGE =
  'If this email is new, a verification link has been sent to it.';

/** The same response whether the email exists or not. */
const GENERIC_PASSWORD_RESET_MESSAGE =
  'If an account exists for this email, a password reset link has been sent to it.';

/** The same response whether the email exists, is verified, or not. */
const GENERIC_VERIFICATION_MESSAGE =
  'If this account exists and is not verified yet, a verification link has been sent to it.';

async function sendVerificationEmail(user: UserDocument): Promise<void> {
  const rawToken = generateOpaqueToken();
  user.emailVerificationTokenHash = hashOpaqueToken(rawToken);
  user.emailVerificationExpiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS);
  await saveUser(user);
  const emailProvider = getEmailProvider();
  await emailProvider.send(buildVerificationEmail(user.name, user.email, rawToken));
}

/** Issues a fresh session: access token, CSRF token and a rotating refresh token. */
async function issueSession(user: UserDocument): Promise<SessionTokens> {
  const accessToken = signAccessToken(user.id as string, user.role);
  const csrfToken = generateOpaqueToken();
  const refreshToken = generateOpaqueToken();
  await createRefreshToken(
    user.id as string,
    hashOpaqueToken(refreshToken),
    createTokenFamilyId(),
  );
  return { accessToken, csrfToken, refreshToken, user: toSafeUser(user) };
}

/**
 * Registers a new student account. If the email is already registered the
 * response is identical — the caller cannot learn whether an account
 * exists. A client-supplied role is impossible: the schema does not
 * accept one and the repository always creates students.
 */
export async function registerUser(input: RegisterInput): Promise<RegistrationResult> {
  const existingUser = await findUserByEmail(input.email);
  if (existingUser !== null) {
    logger.info(
      { email: input.email },
      'Registration attempt for an already-registered email — generic response returned',
    );
    return { email: input.email, emailVerificationRequired: true };
  }

  const passwordHash = await hashPassword(input.password);
  const user = await createUser({
    name: input.name,
    email: input.email,
    passwordHash,
  });
  await sendVerificationEmail(user);
  logger.info({ userId: user.id }, 'New student account registered');
  return { email: user.email, emailVerificationRequired: true };
}

/**
 * Authenticates a user. Wrong email and wrong password produce the exact
 * same generic 401 so the caller cannot enumerate accounts. Suspended
 * accounts are denied with a 403.
 */
export async function loginUser(input: LoginInput): Promise<SessionTokens> {
  const user = await findUserByEmailWithPassword(input.email);
  if (user === null) {
    throw unauthorizedError('Invalid email or password');
  }
  const passwordMatches = await verifyPassword(input.password, user.passwordHash);
  if (!passwordMatches) {
    throw unauthorizedError('Invalid email or password');
  }
  if (user.status !== 'active') {
    throw forbiddenError('This account has been suspended');
  }

  user.lastLoginAt = new Date();
  await saveUser(user);
  logger.info({ userId: user.id }, 'User logged in');
  return issueSession(user);
}

/**
 * Signs in with a Google ID token. A new Google user gets a student
 * account with their Google-verified email, so no verification email is
 * needed. An existing password account with the same verified email is
 * linked to the Google account, so both sign-in methods keep working.
 * Google-only accounts get an unusable random password hash — they sign
 * in with Google, or set a password later via forgot-password. Suspended
 * accounts are denied with a 403, like password login.
 */
export async function loginWithGoogle(input: GoogleSignInInput): Promise<SessionTokens> {
  const profile = await verifyGoogleIdToken(input.idToken);
  let user = await findUserByGoogleId(profile.googleId);
  if (user === null) {
    user = await findUserByEmail(profile.email);
  }
  if (user === null) {
    const unusablePasswordHash = await hashPassword(generateOpaqueToken());
    user = await createUser({
      name: profile.name,
      email: profile.email,
      passwordHash: unusablePasswordHash,
      googleId: profile.googleId,
      emailVerified: true,
      avatarUrl: profile.picture,
    });
    logger.info({ userId: user.id }, 'New student account created via Google sign-in');
  } else if (user.googleId === undefined) {
    user.googleId = profile.googleId;
    user.emailVerified = true;
    if (profile.picture !== undefined && user.avatarUrl === undefined) {
      user.avatarUrl = profile.picture;
    }
    await saveUser(user);
    logger.info({ userId: user.id }, 'Google account linked to existing account');
  }
  if (user.status !== 'active') {
    throw forbiddenError('This account has been suspended');
  }
  user.lastLoginAt = new Date();
  await saveUser(user);
  logger.info({ userId: user.id }, 'User signed in with Google');
  return issueSession(user);
}

/**
 * Rotates a refresh token. Presenting an already-revoked token proves
 * theft, so the entire token family is revoked and the caller is denied.
 */
export async function refreshSession(refreshTokenValue: string): Promise<SessionTokens> {
  const tokenHash = hashOpaqueToken(refreshTokenValue);
  const storedToken = await findRefreshTokenByHash(tokenHash);
  if (storedToken === null) {
    throw unauthorizedError('Invalid or expired refresh token');
  }
  if (storedToken.revokedAt !== undefined) {
    await revokeRefreshTokenFamily(storedToken.familyId);
    logger.warn(
      { familyId: storedToken.familyId },
      'Revoked refresh token presented — token family revoked (possible theft)',
    );
    throw unauthorizedError('Invalid or expired refresh token');
  }
  if (storedToken.expiresAt.getTime() <= Date.now()) {
    await revokeRefreshToken(storedToken);
    throw unauthorizedError('Invalid or expired refresh token');
  }

  const user = await findUserById(String(storedToken.userId));
  if (user === null || user.status !== 'active') {
    await revokeRefreshToken(storedToken);
    throw unauthorizedError('Invalid or expired refresh token');
  }

  const newRefreshToken = generateOpaqueToken();
  const newTokenHash = hashOpaqueToken(newRefreshToken);
  await revokeRefreshToken(storedToken, newTokenHash);
  await createRefreshToken(
    String(storedToken.userId),
    newTokenHash,
    storedToken.familyId,
  );

  const accessToken = signAccessToken(user.id as string, user.role);
  const csrfToken = generateOpaqueToken();
  logger.info({ userId: user.id }, 'Refresh token rotated');
  return { accessToken, csrfToken, refreshToken: newRefreshToken, user: toSafeUser(user) };
}

/** Revokes a single refresh token (logout). A missing token is not an error. */
export async function logoutUser(refreshTokenValue: string | undefined): Promise<void> {
  if (refreshTokenValue === undefined || refreshTokenValue === '') {
    return;
  }
  const storedToken = await findRefreshTokenByHash(hashOpaqueToken(refreshTokenValue));
  if (storedToken !== null && storedToken.revokedAt === undefined) {
    await revokeRefreshToken(storedToken);
  }
}

/** Verifies an email address from a one-time link token. */
export async function verifyUserEmail(rawToken: string): Promise<SafeUser> {
  const user = await findUserByVerificationTokenHash(hashOpaqueToken(rawToken));
  if (user === null) {
    throw badRequestError('This verification link is invalid or has expired');
  }
  user.emailVerified = true;
  user.emailVerificationTokenHash = undefined;
  user.emailVerificationExpiresAt = undefined;
  await saveUser(user);
  logger.info({ userId: user.id }, 'Email address verified');
  return toSafeUser(user);
}

/** Re-sends the verification email. The response never reveals whether the account exists. */
export async function resendVerificationEmail(
  input: ResendVerificationInput,
): Promise<{ message: string }> {
  const user = await findUserByEmail(input.email);
  if (user !== null && !user.emailVerified) {
    await sendVerificationEmail(user);
  }
  return { message: GENERIC_VERIFICATION_MESSAGE };
}

/** Starts a password reset. The response never reveals whether the account exists. */
export async function requestPasswordReset(
  input: ForgotPasswordInput,
): Promise<{ message: string }> {
  const user = await findUserByEmail(input.email);
  if (user !== null) {
    const rawToken = generateOpaqueToken();
    user.passwordResetTokenHash = hashOpaqueToken(rawToken);
    user.passwordResetExpiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
    await saveUser(user);
    const emailProvider = getEmailProvider();
    await emailProvider.send(buildPasswordResetEmail(user.name, user.email, rawToken));
  }
  return { message: GENERIC_PASSWORD_RESET_MESSAGE };
}

/**
 * Completes a password reset from a one-time link token. The token is
 * cleared and every session is revoked, so a stolen reset link cannot be
 * reused and old sessions die immediately.
 */
export async function resetUserPassword(input: ResetPasswordInput): Promise<SafeUser> {
  const user = await findUserByPasswordResetTokenHash(hashOpaqueToken(input.token));
  if (user === null) {
    throw badRequestError('This password reset link is invalid or has expired');
  }
  user.passwordHash = await hashPassword(input.password);
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
  await saveUser(user);
  await revokeAllRefreshTokensForUser(user.id as string);
  logger.info({ userId: user.id }, 'Password reset completed — all sessions revoked');
  return toSafeUser(user);
}

/**
 * Changes the authenticated user's password. Other sessions are revoked;
 * the current session (identified by its refresh token hash) keeps working.
 */
export async function changeUserPassword(
  userId: string,
  input: ChangePasswordInput,
  currentRefreshTokenHash?: string,
): Promise<SafeUser> {
  const user = await findUserByIdWithPassword(userId);
  if (user === null) {
    throw unauthorizedError('Authentication is required');
  }
  const currentPasswordMatches = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!currentPasswordMatches) {
    throw unauthorizedError('The current password is incorrect');
  }
  user.passwordHash = await hashPassword(input.password);
  await saveUser(user);
  await revokeAllRefreshTokensForUserExcept(user.id as string, currentRefreshTokenHash);
  logger.info({ userId: user.id }, 'Password changed — other sessions revoked');
  return toSafeUser(user);
}

/** Returns the authenticated user's public profile. */
export async function getCurrentUser(userId: string): Promise<SafeUser> {
  const user = await findUserById(userId);
  if (user === null) {
    throw unauthorizedError('Authentication is required');
  }
  return toSafeUser(user);
}

/** Updates the authenticated user's display name, bio and avatar URL. */
export async function updateUserProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<SafeUser> {
  const user = await findUserById(userId);
  if (user === null) {
    throw unauthorizedError('Authentication is required');
  }
  if (input.name !== undefined) {
    user.name = input.name;
  }
  if (input.bio !== undefined) {
    user.bio = input.bio;
  }
  if (input.avatarUrl !== undefined) {
    user.avatarUrl = input.avatarUrl;
  }
  await saveUser(user);
  return toSafeUser(user);
}

export { GENERIC_REGISTRATION_MESSAGE };
