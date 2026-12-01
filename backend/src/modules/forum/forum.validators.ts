import { z } from 'zod';
import { isObjectId } from '../../utils/ids';

/**
 * Zod schemas for the forum endpoints. Validation runs in middleware
 * before any business logic, so services only ever receive valid data.
 */

const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
};

const objectIdParam = (label: string): z.ZodType<string> =>
  z.string().refine((value) => isObjectId(value), `${label} must be a valid id`);

/** GET /courses/:courseId/forum/threads — a course's threads. */
export const forumThreadListQuerySchema = z.object({
  ...paginationQuery,
});

export type ForumThreadListQuery = z.infer<typeof forumThreadListQuerySchema>;

/** GET /courses/:courseId/forum/threads/:threadId/posts — a thread's posts. */
export const forumPostListQuerySchema = z.object({
  ...paginationQuery,
});

export type ForumPostListQuery = z.infer<typeof forumPostListQuerySchema>;

/** POST /courses/:courseId/forum/threads — start a thread. */
export const createThreadSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(200),
    body: z.string().trim().min(1, 'Body is required').max(10000),
  })
  .strict();

export type CreateThreadInput = z.infer<typeof createThreadSchema>;

/** POST /courses/:courseId/forum/threads/:threadId/posts — answer or reply. */
export const createPostSchema = z
  .object({
    body: z.string().trim().min(1, 'Body is required').max(10000),
    parentPostId: objectIdParam('Parent post').optional(),
  })
  .strict();

export type CreatePostInput = z.infer<typeof createPostSchema>;

/** POST /courses/:courseId/forum/threads/:threadId/lock — lock or unlock. */
export const lockThreadSchema = z
  .object({
    isLocked: z.boolean(),
  })
  .strict();

export type LockThreadInput = z.infer<typeof lockThreadSchema>;

export const courseIdParamSchema = z.object({
  courseId: objectIdParam('Course'),
});

export type CourseIdParams = z.infer<typeof courseIdParamSchema>;

export const threadParamSchema = z.object({
  courseId: objectIdParam('Course'),
  threadId: objectIdParam('Thread'),
});

export type ThreadParams = z.infer<typeof threadParamSchema>;

export const postParamSchema = z.object({
  courseId: objectIdParam('Course'),
  threadId: objectIdParam('Thread'),
  postId: objectIdParam('Post'),
});

export type PostParams = z.infer<typeof postParamSchema>;
