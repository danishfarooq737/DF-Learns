import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  createPost,
  createThread,
  deletePost,
  deleteThread,
  getThread,
  listThreads,
  setThreadLocked,
} from './forum.controller';
import {
  courseIdParamSchema,
  createPostSchema,
  createThreadSchema,
  forumPostListQuerySchema,
  forumThreadListQuerySchema,
  lockThreadSchema,
  postParamSchema,
  threadParamSchema,
} from './forum.validators';

/**
 * Forum routes, mounted under /api/v1/courses (paths carry the
 * /:courseId/forum/... prefix). Every route is authenticated; the
 * service enforces forum access (enrolled student, course instructor
 * or admin) and moderation rules (author / instructor / admin).
 */
export const forumRoutes = Router();

forumRoutes.get(
  '/:courseId/forum/threads',
  asyncHandler(authenticate),
  validateParams(courseIdParamSchema),
  validateQuery(forumThreadListQuerySchema),
  asyncHandler(listThreads),
);

forumRoutes.post(
  '/:courseId/forum/threads',
  asyncHandler(authenticate),
  validateParams(courseIdParamSchema),
  validateBody(createThreadSchema),
  asyncHandler(createThread),
);

forumRoutes.get(
  '/:courseId/forum/threads/:threadId',
  asyncHandler(authenticate),
  validateParams(threadParamSchema),
  validateQuery(forumPostListQuerySchema),
  asyncHandler(getThread),
);

forumRoutes.post(
  '/:courseId/forum/threads/:threadId/posts',
  asyncHandler(authenticate),
  validateParams(threadParamSchema),
  validateBody(createPostSchema),
  asyncHandler(createPost),
);

forumRoutes.delete(
  '/:courseId/forum/threads/:threadId',
  asyncHandler(authenticate),
  validateParams(threadParamSchema),
  asyncHandler(deleteThread),
);

forumRoutes.delete(
  '/:courseId/forum/threads/:threadId/posts/:postId',
  asyncHandler(authenticate),
  validateParams(postParamSchema),
  asyncHandler(deletePost),
);

forumRoutes.post(
  '/:courseId/forum/threads/:threadId/lock',
  asyncHandler(authenticate),
  validateParams(threadParamSchema),
  validateBody(lockThreadSchema),
  asyncHandler(setThreadLocked),
);
