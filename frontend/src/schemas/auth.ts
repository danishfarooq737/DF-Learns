import { z } from 'zod';

/**
 * Client-side form validation schemas. These mirror the backend Zod
 * validators so users get instant feedback; the backend still validates
 * everything again and is the final authority.
 */

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address');

/** Minimum 8 characters with at least one lowercase, one uppercase and one digit. */
const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password is too long')
  .regex(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/,
    'Password must include a lowercase letter, an uppercase letter and a number',
  );

function withPasswordConfirmation<T extends z.ZodRawShape>(shape: T) {
  return z
    .object({ ...shape, confirmPassword: z.string() })
    .refine((values) => values.password === values.confirmPassword, {
      message: 'Passwords do not match',
      path: ['confirmPassword'],
    });
}

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
});

export const signUpSchema = withPasswordConfirmation({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: emailSchema,
  password: strongPasswordSchema,
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = withPasswordConfirmation({
  password: strongPasswordSchema,
});

export const changePasswordSchema = withPasswordConfirmation({
  currentPassword: z.string().min(1, 'Current password is required'),
  password: strongPasswordSchema,
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  bio: z.string().trim().max(500, 'Bio must be at most 500 characters').optional(),
  avatarUrl: z
    .string()
    .trim()
    .url('Avatar must be a valid URL')
    .optional()
    .or(z.literal('')),
});

export type SignInFormValues = z.infer<typeof signInSchema>;
export type SignUpFormValues = z.infer<typeof signUpSchema>;
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>;
export type UpdateProfileFormValues = z.infer<typeof updateProfileSchema>;
