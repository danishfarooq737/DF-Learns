import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { unauthorizedError } from './appError';

/** Access tokens live 15 minutes — short enough that a leak is low-value. */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/** Refresh tokens live 7 days and rotate on every use. */
export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Email verification links live 24 hours. */
export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

/** Password reset links live 1 hour and are single-use. */
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

export interface AccessTokenPayload {
  sub: string;
  role: string;
  type: 'access';
}

/** Signs a short-lived JWT access token. The role inside is server-issued, never client-supplied. */
export function signAccessToken(userId: string, role: string): string {
  const payload: AccessTokenPayload = { sub: userId, role, type: 'access' };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, { expiresIn: ACCESS_TOKEN_TTL_SECONDS });
}

/**
 * Verifies a JWT access token and returns its payload. Any verification
 * failure (bad signature, wrong secret, expired, wrong type) becomes a
 * generic 401 — the caller never learns which check failed.
 */
export function verifyAccessToken(token: string): AccessTokenPayload {
  let decoded: unknown;
  try {
    decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
  } catch {
    throw unauthorizedError('Invalid or expired access token');
  }
  if (typeof decoded !== 'object' || decoded === null) {
    throw unauthorizedError('Invalid or expired access token');
  }
  const candidate = decoded as { sub?: unknown; role?: unknown; type?: unknown };
  if (
    candidate.type !== 'access' ||
    typeof candidate.sub !== 'string' ||
    typeof candidate.role !== 'string'
  ) {
    throw unauthorizedError('Invalid or expired access token');
  }
  return { sub: candidate.sub, role: candidate.role, type: 'access' };
}

/**
 * Generates a high-entropy opaque token (refresh tokens, email verification
 * and password reset tokens). The raw value is only ever sent to the user;
 * only its hash is stored in the database.
 */
export function generateOpaqueToken(byteLength = 32): string {
  return randomBytes(byteLength).toString('hex');
}

/** SHA-256 hash used to store opaque tokens — the raw token is never persisted. */
export function hashOpaqueToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Constant-time comparison of two strings (used for CSRF tokens). */
export function safeEqualStrings(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, 'utf8');
  const rightBuffer = Buffer.from(right, 'utf8');
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return timingSafeEqual(leftBuffer, rightBuffer);
}
