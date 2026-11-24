import { z } from 'zod';

/**
 * Zod schemas for every auth endpoint. Validation runs in middleware before
 * any business logic, so services only ever receive valid data.
 */

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(254, 'Email address is too long');

/** Minimum 8 characters with at least one lowercase, one uppercase and one digit. */
const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password is too long')
  .regex(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/,
    'Password must include a lowercase letter, an uppercase letter and a number',
  );

function withPasswordConfirmation<T extends { password: string }>(schema: z.ZodType<T>) {
  return schema.refine((values) => {
    const candidate = values as unknown as { password: string; confirmPassword: string };
    return candidate.password === candidate.confirmPassword;
  }, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
}

export const registerSchema = withPasswordConfirmation(
  z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    email: emailSchema,
    password: strongPasswordSchema,
    confirmPassword: z.string(),
    // Any client-supplied `role` is ignored by the service — it is not
    // part of this schema on purpose.
  }),
);

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
});

/** Google Identity Services ID token, sent by the frontend after the user picks a Google account. */
export const googleSignInSchema = z.object({
  idToken: z.string().min(1, 'Google sign-in token is required'),
});

export const verifyEmailSchema = z.object({
  token: z.string().min(1, 'Verification token is required'),
});

export const resendVerificationSchema = z.object({
  email: emailSchema,
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = withPasswordConfirmation(
  z.object({
    token: z.string().min(1, 'Reset token is required'),
    password: strongPasswordSchema,
    confirmPassword: z.string(),
  }),
);

export const changePasswordSchema = withPasswordConfirmation(
  z.object({
    currentPassword: z.string().min(1, 'Current password is required'),
    password: strongPasswordSchema,
    confirmPassword: z.string(),
  }),
);

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
  bio: z.string().trim().max(500, 'Bio must be at most 500 characters').optional(),
  avatarUrl: z.string().url('Avatar must be a valid URL').optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type GoogleSignInInput = z.infer<typeof googleSignInSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
