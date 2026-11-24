import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { env } from '../config/env';
import { AppError } from '../utils/appError';
import {
  generateOpaqueToken,
  hashOpaqueToken,
  safeEqualStrings,
  signAccessToken,
  verifyAccessToken,
} from '../utils/tokens';

describe('access tokens', () => {
  it('signs and verifies a round-trip payload', () => {
    const token = signAccessToken('user-id-123', 'student');
    const payload = verifyAccessToken(token);

    expect(payload.sub).toBe('user-id-123');
    expect(payload.role).toBe('student');
    expect(payload.type).toBe('access');
  });

  it('rejects a token signed with a different secret', () => {
    const foreignToken = jwt.sign(
      { sub: 'user-id-123', role: 'admin', type: 'access' },
      'a-completely-different-secret-that-is-long-enough',
      { expiresIn: '15m' },
    );

    expect(() => verifyAccessToken(foreignToken)).toThrow(AppError);
    try {
      verifyAccessToken(foreignToken);
    } catch (error) {
      expect((error as AppError).statusCode).toBe(401);
    }
  });

  it('rejects an expired token', () => {
    const expiredToken = jwt.sign(
      { sub: 'user-id-123', role: 'student', type: 'access' },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '-1s' },
    );

    expect(() => verifyAccessToken(expiredToken)).toThrow(AppError);
  });

  it('rejects a token whose type is not access', () => {
    const refreshLikeToken = jwt.sign(
      { sub: 'user-id-123', role: 'student', type: 'refresh' },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '15m' },
    );

    expect(() => verifyAccessToken(refreshLikeToken)).toThrow(AppError);
  });
});

describe('opaque tokens', () => {
  it('generates unique high-entropy tokens', () => {
    const firstToken = generateOpaqueToken();
    const secondToken = generateOpaqueToken();

    expect(firstToken).not.toBe(secondToken);
    expect(firstToken.length).toBe(64);
  });

  it('hashes deterministically — the same token always hashes the same way', () => {
    expect(hashOpaqueToken('some-token')).toBe(hashOpaqueToken('some-token'));
    expect(hashOpaqueToken('some-token')).not.toBe(hashOpaqueToken('another-token'));
    expect(hashOpaqueToken('some-token')).not.toBe('some-token');
  });
});

describe('constant-time string comparison', () => {
  it('returns true for identical strings and false otherwise', () => {
    expect(safeEqualStrings('csrf-token-abc', 'csrf-token-abc')).toBe(true);
    expect(safeEqualStrings('csrf-token-abc', 'csrf-token-abd')).toBe(false);
    expect(safeEqualStrings('short', 'much-longer-string')).toBe(false);
  });
});
