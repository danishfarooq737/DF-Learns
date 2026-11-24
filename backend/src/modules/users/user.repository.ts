import { UserModel, type UserDocument } from './user.model';

/**
 * Data access for users. Password hashes and one-time token hashes are
 * excluded from query results by default (select: false on the schema) and
 * are only loaded by the methods that explicitly need them.
 */

export async function findUserByEmail(email: string): Promise<UserDocument | null> {
  return UserModel.findOne({ email: email.toLowerCase() }).exec();
}

/** Loads a user together with the password hash — login only. */
export async function findUserByEmailWithPassword(
  email: string,
): Promise<UserDocument | null> {
  return UserModel.findOne({ email: email.toLowerCase() })
    .select('+passwordHash')
    .exec();
}

export async function findUserByGoogleId(googleId: string): Promise<UserDocument | null> {
  return UserModel.findOne({ googleId }).exec();
}

export async function findUserById(userId: string): Promise<UserDocument | null> {
  return UserModel.findById(userId).exec();
}

/** Loads a user by id together with the password hash — password change only. */
export async function findUserByIdWithPassword(userId: string): Promise<UserDocument | null> {
  return UserModel.findById(userId).select('+passwordHash').exec();
}

export async function findUserByVerificationTokenHash(
  tokenHash: string,
): Promise<UserDocument | null> {
  return UserModel.findOne({
    emailVerificationTokenHash: tokenHash,
    emailVerificationExpiresAt: { $gt: new Date() },
  })
    .select('+emailVerificationTokenHash +emailVerificationExpiresAt')
    .exec();
}

export async function findUserByPasswordResetTokenHash(
  tokenHash: string,
): Promise<UserDocument | null> {
  return UserModel.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
  })
    .select('+passwordResetTokenHash +passwordResetExpiresAt')
    .exec();
}

export async function createUser(attributes: {
  name: string;
  email: string;
  passwordHash: string;
  /** Google account id, for accounts created by Google sign-in. */
  googleId?: string | undefined;
  /** Google already verified the email, so no verification email is needed. */
  emailVerified?: boolean | undefined;
  avatarUrl?: string | undefined;
}): Promise<UserDocument> {
  const user = new UserModel({
    name: attributes.name,
    email: attributes.email.toLowerCase(),
    passwordHash: attributes.passwordHash,
    role: 'student',
    emailVerified: attributes.emailVerified ?? false,
    status: 'active',
    googleId: attributes.googleId,
    avatarUrl: attributes.avatarUrl,
  });
  await user.save();
  return user;
}

/** Persists changes made to a loaded user document. */
export async function saveUser(user: UserDocument): Promise<UserDocument> {
  await user.save();
  return user;
}
