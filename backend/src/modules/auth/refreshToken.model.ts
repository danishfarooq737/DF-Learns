import mongoose, { Schema, type Types } from 'mongoose';

export interface RefreshTokenAttributes {
  userId: Types.ObjectId;
  /** SHA-256 hash of the opaque refresh token. The raw token is never stored. */
  tokenHash: string;
  /**
   * Token family: all tokens issued from one login share a family id.
   * Presenting a revoked token proves theft, so the whole family is revoked.
   */
  familyId: string;
  expiresAt: Date;
  revokedAt?: Date;
  /** Hash of the token that replaced this one during rotation. */
  replacedByTokenHash?: string;
}

export interface RefreshTokenDocument extends RefreshTokenAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type RefreshTokenModel = mongoose.Model<RefreshTokenDocument>;

const refreshTokenSchema = new Schema<RefreshTokenDocument, RefreshTokenModel>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true, index: true },
    familyId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, required: false },
    replacedByTokenHash: { type: String, required: false },
  },
  { timestamps: true },
);

// Expired refresh tokens are removed automatically by MongoDB.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshTokenModel: RefreshTokenModel =
  (mongoose.models.RefreshToken as RefreshTokenModel | undefined) ??
  mongoose.model<RefreshTokenDocument, RefreshTokenModel>(
    'RefreshToken',
    refreshTokenSchema,
  );
