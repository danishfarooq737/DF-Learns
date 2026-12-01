import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { requireAuthenticatedUserId } from '../../utils/requestUser';
import {
  addBookmark as addBookmarkService,
  deleteNote as deleteNoteService,
  getBookmarkStatus as getBookmarkStatusService,
  getNoteForLesson as getNoteForLessonService,
  listMyBookmarks as listMyBookmarksService,
  listMyNotes as listMyNotesService,
  removeBookmark as removeBookmarkService,
  updateNote as updateNoteService,
  upsertNoteForLesson as upsertNoteForLessonService,
} from './notes.service';
import type {
  BookmarkBodyInput,
  LessonIdParams,
  MyItemsListQuery,
  NoteBodyInput,
  NoteContentInput,
  NoteIdParams,
} from './notes.validators';

/** GET /api/v1/lessons/:lessonId/notes — the caller's own note for one lesson. */
export async function getNoteForLesson(request: Request, response: Response): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const { lessonId } = request.validatedParams as LessonIdParams;
  const result = await getNoteForLessonService(userId, lessonId);
  sendSuccess(response, 200, { note: result }, 'Note retrieved');
}

/** POST /api/v1/lessons/:lessonId/notes — write or replace the note for a lesson. */
export async function upsertNoteForLesson(
  request: Request,
  response: Response,
): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const { lessonId } = request.validatedParams as LessonIdParams;
  const input = request.body as NoteBodyInput;
  const result = await upsertNoteForLessonService(userId, lessonId, input);
  sendSuccess(
    response,
    result.created ? 201 : 200,
    { note: result.note },
    result.created ? 'Note created' : 'Note updated',
  );
}

/** PUT /api/v1/notes/:noteId — update the caller's own note. */
export async function updateNote(request: Request, response: Response): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const { noteId } = request.validatedParams as NoteIdParams;
  const input = request.body as NoteContentInput;
  const result = await updateNoteService(userId, noteId, input);
  sendSuccess(response, 200, { note: result }, 'Note updated');
}

/** DELETE /api/v1/notes/:noteId — delete the caller's own note. */
export async function deleteNote(request: Request, response: Response): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const { noteId } = request.validatedParams as NoteIdParams;
  await deleteNoteService(userId, noteId);
  sendSuccess(response, 200, {}, 'Note deleted');
}

/** GET /api/v1/notes/my — the caller's own notes, newest first. */
export async function listMyNotes(request: Request, response: Response): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const query = request.validatedQuery as MyItemsListQuery;
  const result = await listMyNotesService(userId, query);
  sendSuccess(response, 200, result, 'Notes retrieved');
}

/** POST /api/v1/lessons/:lessonId/bookmarks — bookmark a lesson. */
export async function addBookmark(request: Request, response: Response): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const { lessonId } = request.validatedParams as LessonIdParams;
  const input = request.body as BookmarkBodyInput;
  const result = await addBookmarkService(userId, lessonId, input.courseId);
  sendSuccess(response, 201, { bookmark: result }, 'Bookmark added');
}

/** DELETE /api/v1/lessons/:lessonId/bookmarks — remove the caller's bookmark. */
export async function removeBookmark(request: Request, response: Response): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const { lessonId } = request.validatedParams as LessonIdParams;
  await removeBookmarkService(userId, lessonId);
  sendSuccess(response, 200, {}, 'Bookmark removed');
}

/** GET /api/v1/lessons/:lessonId/bookmarks — whether the caller bookmarked it. */
export async function getBookmarkStatus(request: Request, response: Response): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const { lessonId } = request.validatedParams as LessonIdParams;
  const result = await getBookmarkStatusService(userId, lessonId);
  sendSuccess(response, 200, result, 'Bookmark status retrieved');
}

/** GET /api/v1/bookmarks/my — the caller's own bookmarks, newest first. */
export async function listMyBookmarks(request: Request, response: Response): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const query = request.validatedQuery as MyItemsListQuery;
  const result = await listMyBookmarksService(userId, query);
  sendSuccess(response, 200, result, 'Bookmarks retrieved');
}
