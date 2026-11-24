import mongoose, { type HydratedDocument, Schema } from 'mongoose';

export type UserRole = 'student' | 'instructor' | 'admin';
export type UserStatus = 'active' | 'suspended';

/** Roles a user can hold. New accounts are always created as `student`. */
export const USER_ROLES: readonly UserRole[] = ['student', 'instructor', 'admin'];

export interface UserAttributes {
  name: string;
  email: string;
  /** bcrypt hash. Never selected by default and never sent to any client. */
  passwordHash: string;
  role: UserRole;
  emailVerified: boolean;
  status: UserStatus;
  avatarUrl?: string | undefined;
  bio?: string | undefined;
  /** Google account id (the `sub` claim) for users who signed in with Google. */
  googleId?: string | undefined;
  /** SHA-256 hash of the email verification token. Raw token is never stored. */
  emailVerificationTokenHash?: string | undefined;
  emailVerificationExpiresAt?: Date | undefined;
  /** SHA-256 hash of the password reset token. Single-use, 1 hour. */
  passwordResetTokenHash?: string | undefined;
  passwordResetExpiresAt?: Date | undefined;
  lastLoginAt?: Date | undefined;
}

export interface UserDocument extends UserAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type UserModel = mongoose.Model<UserDocument>;

/** The safe public shape of a user — what API responses are allowed to carry. */
export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  emailVerified: boolean;
  status: UserStatus;
  avatarUrl?: string;
  bio?: string;
  createdAt: string;
  updatedAt: string;
}

/** Converts a user document into its safe public shape, stripping every secret. */
export function toSafeUser(user: UserDocument): SafeUser {
  const safeUser: SafeUser = {
    id: user.id as string,
    name: user.name,
    email: user.email,
    role: user.role,
    emailVerified: user.emailVerified,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
  if (user.avatarUrl !== undefined) {
    safeUser.avatarUrl = user.avatarUrl;
  }
  if (user.bio !== undefined) {
    safeUser.bio = user.bio;
  }
  return safeUser;
}

const userSchema = new Schema<UserDocument, UserModel>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: USER_ROLES, default: 'student', required: true, index: true },
    emailVerified: { type: Boolean, default: false, required: true },
    status: { type: String, enum: ['active', 'suspended'], default: 'active', required: true },
    avatarUrl: { type: String, required: false },
    bio: { type: String, required: false, maxlength: 500 },
    googleId: { type: String, required: false, unique: true, sparse: true, index: true },
    emailVerificationTokenHash: { type: String, required: false, select: false, index: true },
    emailVerificationExpiresAt: { type: Date, required: false },
    passwordResetTokenHash: { type: String, required: false, select: false, index: true },
    passwordResetExpiresAt: { type: Date, required: false },
    lastLoginAt: { type: Date, required: false },
  },
  { timestamps: true },
);

export type UserHydratedDocument = HydratedDocument<UserDocument>;

export const UserModel: UserModel =
  (mongoose.models.User as UserModel | undefined) ??
  mongoose.model<UserDocument, UserModel>('User', userSchema);
