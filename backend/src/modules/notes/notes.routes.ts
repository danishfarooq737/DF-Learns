import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  addBookmark,
  deleteNote,
  getBookmarkStatus,
  getNoteForLesson,
  listMyBookmarks,
  listMyNotes,
  removeBookmark,
  updateNote,
  upsertNoteForLesson,
} from './notes.controller';
import {
  bookmarkBodySchema,
  lessonIdParamSchema,
  myItemsListQuerySchema,
  noteBodySchema,
  noteContentSchema,
  noteIdParamSchema,
} from './notes.validators';

/**
 * Notes & bookmarks routes, mounted under /api/v1. Every route is
 * authenticated; the service scopes every read and write to the
 * caller, so notes and bookmarks stay private to their owner.
 */
export const notesRoutes = Router();

notesRoutes.get(
  '/lessons/:lessonId/notes',
  asyncHandler(authenticate),
  validateParams(lessonIdParamSchema),
  asyncHandler(getNoteForLesson),
);

notesRoutes.post(
  '/lessons/:lessonId/notes',
  asyncHandler(authenticate),
  validateParams(lessonIdParamSchema),
  validateBody(noteBodySchema),
  asyncHandler(upsertNoteForLesson),
);

notesRoutes.put(
  '/notes/:noteId',
  asyncHandler(authenticate),
  validateParams(noteIdParamSchema),
  validateBody(noteContentSchema),
  asyncHandler(updateNote),
);

notesRoutes.delete(
  '/notes/:noteId',
  asyncHandler(authenticate),
  validateParams(noteIdParamSchema),
  asyncHandler(deleteNote),
);

notesRoutes.get(
  '/notes/my',
  asyncHandler(authenticate),
  validateQuery(myItemsListQuerySchema),
  asyncHandler(listMyNotes),
);

notesRoutes.get(
  '/lessons/:lessonId/bookmarks',
  asyncHandler(authenticate),
  validateParams(lessonIdParamSchema),
  asyncHandler(getBookmarkStatus),
);

notesRoutes.post(
  '/lessons/:lessonId/bookmarks',
  asyncHandler(authenticate),
  validateParams(lessonIdParamSchema),
  validateBody(bookmarkBodySchema),
  asyncHandler(addBookmark),
);

notesRoutes.delete(
  '/lessons/:lessonId/bookmarks',
  asyncHandler(authenticate),
  validateParams(lessonIdParamSchema),
  asyncHandler(removeBookmark),
);

notesRoutes.get(
  '/bookmarks/my',
  asyncHandler(authenticate),
  validateQuery(myItemsListQuerySchema),
  asyncHandler(listMyBookmarks),
);
