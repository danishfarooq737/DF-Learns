import { z } from 'zod';
import { isObjectId } from '../../utils/ids';

/**
 * Zod schemas for the notes & bookmarks endpoints. Validation runs in
 * middleware before any business logic, so services only receive valid
 * data.
 */

const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
};

const objectIdParam = (label: string): z.ZodType<string> =>
  z.string().refine((value) => isObjectId(value), `${label} must be a valid id`);

/** GET /api/v1/notes/my and GET /api/v1/bookmarks/my — the caller's own items. */
export const myItemsListQuerySchema = z.object({
  ...paginationQuery,
});

export type MyItemsListQuery = z.infer<typeof myItemsListQuerySchema>;

/** POST /api/v1/lessons/:lessonId/notes and PUT /api/v1/notes/:noteId. */
export const noteContentSchema = z
  .object({
    content: z.string().trim().min(1, 'Content is required').max(20000),
  })
  .strict();

export type NoteContentInput = z.infer<typeof noteContentSchema>;

/** POST /api/v1/lessons/:lessonId/bookmarks — the lesson's course id. */
export const bookmarkBodySchema = z
  .object({
    courseId: objectIdParam('Course'),
  })
  .strict();

export type BookmarkBodyInput = z.infer<typeof bookmarkBodySchema>;

/** POST /api/v1/lessons/:lessonId/notes — the note body also carries its course id. */
export const noteBodySchema = z
  .object({
    content: z.string().trim().min(1, 'Content is required').max(20000),
    courseId: objectIdParam('Course'),
  })
  .strict();

export type NoteBodyInput = z.infer<typeof noteBodySchema>;

export const lessonIdParamSchema = z.object({
  lessonId: objectIdParam('Lesson'),
});

export type LessonIdParams = z.infer<typeof lessonIdParamSchema>;

export const noteIdParamSchema = z.object({
  noteId: objectIdParam('Note'),
});

export type NoteIdParams = z.infer<typeof noteIdParamSchema>;
