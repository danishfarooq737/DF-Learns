import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  generateCaption,
  getSocialPost,
  getSocialPublisherConfig,
  listSocialPosts,
  publishPost,
} from './socialPublisher.controller';
import {
  generateCaptionSchema,
  publishPostSchema,
  socialPostIdParamSchema,
  socialPostListQuerySchema,
} from './socialPublisher.validators';

/**
 * Social Publisher routes, mounted under /api/v1/admin/social-publisher.
 * Admin only, on every route: publishing to the project's social
 * accounts is an admin action, and the config endpoint must never leak
 * tokens (it returns booleans only).
 */
export const socialPublisherRoutes = Router();

socialPublisherRoutes.use(asyncHandler(authenticate), requireRole('admin'));

socialPublisherRoutes.post(
  '/caption',
  validateBody(generateCaptionSchema),
  asyncHandler(generateCaption),
);

socialPublisherRoutes.post(
  '/publish',
  validateBody(publishPostSchema),
  asyncHandler(publishPost),
);

socialPublisherRoutes.get(
  '/config',
  asyncHandler(getSocialPublisherConfig),
);

socialPublisherRoutes.get(
  '/posts',
  validateQuery(socialPostListQuerySchema),
  asyncHandler(listSocialPosts),
);

socialPublisherRoutes.get(
  '/posts/:postId',
  validateParams(socialPostIdParamSchema),
  asyncHandler(getSocialPost),
);
