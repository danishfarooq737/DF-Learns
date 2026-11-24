import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireCsrf } from '../../middleware/csrf';
import { createRateLimiter } from '../../middleware/rateLimit';
import { validateBody } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  changePassword,
  forgotPassword,
  getMe,
  googleSignIn,
  login,
  logout,
  refresh,
  register,
  resendVerification,
  resetPassword,
  updateProfile,
  verifyEmail,
} from './auth.controller';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  googleSignInSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from './auth.validators';

export const authRoutes = Router();

const emailKeySelector = (request: { body?: { email?: unknown } }): string => {
  const email = request.body?.email;
  return typeof email === 'string' ? email.toLowerCase() : '';
};

/** 5 login attempts per 15 minutes per IP + email, then 429. */
const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 5,
  keyPrefix: 'login',
  message: 'Too many login attempts. Please try again in 15 minutes.',
  keySelector: emailKeySelector,
});

/** 10 registrations per hour per IP — stops mass account creation. */
const registerRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxAttempts: 10,
  keyPrefix: 'register',
  message: 'Too many registration attempts. Please try again later.',
});

/** 5 email-sending requests per hour per IP + email. */
const emailActionRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxAttempts: 5,
  keyPrefix: 'email-action',
  message: 'Too many requests. Please try again later.',
  keySelector: emailKeySelector,
});

/**
 * 10 token-redemption attempts per hour per IP, per endpoint. Verification
 * and reset tokens are 256-bit values, so guessing is infeasible — these
 * limiters exist to stop automated probing and abuse, not to make
 * guessing "hard enough". verify-email and reset-password previously had
 * no limiter at all (Sprint 9 audit finding). Separate counters per
 * endpoint, so a flood on one does not block the other.
 */
const verifyEmailRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxAttempts: 10,
  keyPrefix: 'verify-email',
  message: 'Too many attempts. Please try again later.',
});

const resetPasswordRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxAttempts: 10,
  keyPrefix: 'reset-password',
  message: 'Too many attempts. Please try again later.',
});

/** 10 Google sign-ins per 15 minutes per IP. The ID token hides the email, so the key is IP-only. */
const googleSignInRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
  keyPrefix: 'google-signin',
  message: 'Too many Google sign-in attempts. Please try again in 15 minutes.',
});

authRoutes.post(
  '/register',
  registerRateLimiter,
  validateBody(registerSchema),
  asyncHandler(register),
);
authRoutes.post('/login', loginRateLimiter, validateBody(loginSchema), asyncHandler(login));
authRoutes.post(
  '/google',
  googleSignInRateLimiter,
  validateBody(googleSignInSchema),
  asyncHandler(googleSignIn),
);
authRoutes.post('/refresh', requireCsrf, asyncHandler(refresh));
authRoutes.post('/logout', requireCsrf, asyncHandler(logout));
authRoutes.get('/me', asyncHandler(authenticate), asyncHandler(getMe));
authRoutes.post(
  '/verify-email',
  verifyEmailRateLimiter,
  validateBody(verifyEmailSchema),
  asyncHandler(verifyEmail),
);
authRoutes.post(
  '/resend-verification',
  emailActionRateLimiter,
  validateBody(resendVerificationSchema),
  asyncHandler(resendVerification),
);
authRoutes.post(
  '/forgot-password',
  emailActionRateLimiter,
  validateBody(forgotPasswordSchema),
  asyncHandler(forgotPassword),
);
authRoutes.post(
  '/reset-password',
  resetPasswordRateLimiter,
  validateBody(resetPasswordSchema),
  asyncHandler(resetPassword),
);
authRoutes.post(
  '/change-password',
  asyncHandler(authenticate),
  validateBody(changePasswordSchema),
  asyncHandler(changePassword),
);
authRoutes.patch(
  '/profile',
  asyncHandler(authenticate),
  validateBody(updateProfileSchema),
  asyncHandler(updateProfile),
);
