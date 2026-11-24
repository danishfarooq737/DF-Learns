import { randomUUID } from 'node:crypto';
import { RefreshTokenModel, type RefreshTokenDocument } from './refreshToken.model';
import { REFRESH_TOKEN_TTL_MS } from '../../utils/tokens';

/**
 * Data access for refresh tokens. Tokens are stored only as SHA-256 hashes;
 * a leaked database still does not yield usable refresh tokens.
 */

export async function createRefreshToken(
  userId: string,
  tokenHash: string,
  familyId: string,
): Promise<RefreshTokenDocument> {
  const refreshToken = new RefreshTokenModel({
    userId,
    tokenHash,
    familyId,
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
  });
  await refreshToken.save();
  return refreshToken;
}

export async function findRefreshTokenByHash(
  tokenHash: string,
): Promise<RefreshTokenDocument | null> {
  return RefreshTokenModel.findOne({ tokenHash }).exec();
}

/** Revokes one token and records which token replaced it (rotation). */
export async function revokeRefreshToken(
  token: RefreshTokenDocument,
  replacedByTokenHash?: string,
): Promise<void> {
  token.revokedAt = new Date();
  if (replacedByTokenHash !== undefined) {
    token.replacedByTokenHash = replacedByTokenHash;
  }
  await token.save();
}

/**
 * Revokes every token in a family. Used when a revoked token is presented
 * again — that proves the token was stolen, so the whole family must die.
 */
export async function revokeRefreshTokenFamily(familyId: string): Promise<void> {
  await RefreshTokenModel.updateMany(
    { familyId, revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date() } },
  ).exec();
}

/** Revokes all of a user's refresh tokens except one (change password keeps the current session). */
export async function revokeAllRefreshTokensForUserExcept(
  userId: string,
  keepTokenHash?: string,
): Promise<void> {
  const filter: Record<string, unknown> = {
    userId,
    revokedAt: { $exists: false },
  };
  if (keepTokenHash !== undefined) {
    filter.tokenHash = { $ne: keepTokenHash };
  }
  await RefreshTokenModel.updateMany(filter, { $set: { revokedAt: new Date() } }).exec();
}

/** Revokes every refresh token a user holds (password reset, logout everywhere). */
export async function revokeAllRefreshTokensForUser(userId: string): Promise<void> {
  await revokeAllRefreshTokensForUserExcept(userId);
}

/** Creates a fresh token family id for a new login. */
export function createTokenFamilyId(): string {
  return randomUUID();
}
