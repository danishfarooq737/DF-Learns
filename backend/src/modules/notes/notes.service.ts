import mongoose from 'mongoose';
import { conflictError, notFoundError } from '../../utils/appError';
import { assertObjectId } from '../../utils/ids';
import {
  buildPaginationMeta,
  buildPaginationParams,
  type PaginationMeta,
} from '../../utils/pagination';
import { findLessonById } from '../curriculum/lesson.repository';
import {
  toLessonBookmarkView,
  toLessonNoteView,
  type LessonBookmarkView,
  type LessonNoteDocument,
  type LessonNoteView,
} from './notes.model';
import {
  countBookmarksForUser,
  countNotesForUser,
  createBookmark,
  createNote,
  deleteBookmarkById,
  deleteNoteById,
  findBookmarkByUserAndLesson,
  findNoteById,
  findNoteByUserAndLesson,
  listBookmarksForUser,
  listNotesForUser,
  saveNote,
} from './notes.repository';
import type { MyItemsListQuery, NoteBodyInput, NoteContentInput } from './notes.validators';

/**
 * Notes & bookmarks (engagement group). Every operation is scoped to
 * the caller: a note or bookmark is visible, editable and deletable
 * only by its owner. A lookup for someone else's note id returns 404
 * (never 403), so private ids cannot be probed.
 */

export interface NoteListView {
  notes: LessonNoteView[];
  pagination: PaginationMeta;
}

export interface BookmarkListView {
  bookmarks: LessonBookmarkView[];
  pagination: PaginationMeta;
}

export interface UpsertNoteResult {
  note: LessonNoteView;
  created: boolean;
}

/** Loads a lesson and checks it belongs to the given course, or 404s. */
async function loadLessonInCourseOrThrow(lessonId: string, courseId: string): Promise<void> {
  const lesson = await findLessonById(assertObjectId(lessonId, 'Lesson'));
  if (lesson === null || lesson.course.toString() !== courseId) {
    throw notFoundError('Lesson');
  }
}

/** Loads a note by id and checks the caller owns it, or 404s. */
async function loadOwnedNoteOrThrow(
  noteId: string,
  userId: string,
): Promise<LessonNoteDocument> {
  const note = await findNoteById(assertObjectId(noteId, 'Note'));
  if (note === null || note.user.toString() !== userId) {
    throw notFoundError('Note');
  }
  return note;
}

/**
 * GET /api/v1/lessons/:lessonId/notes — the caller's own note for one
 * lesson. 404 when no note exists yet (the frontend treats that as
 * "no note written").
 */
export async function getNoteForLesson(
  userId: string,
  lessonId: string,
): Promise<LessonNoteView> {
  const note = await findNoteByUserAndLesson(userId, assertObjectId(lessonId, 'Lesson'));
  if (note === null) {
    throw notFoundError('Note');
  }
  return toLessonNoteView(note);
}

/**
 * POST /api/v1/lessons/:lessonId/notes — write a note, or replace the
 * existing one for the same lesson (one note per user + lesson).
 */
export async function upsertNoteForLesson(
  userId: string,
  lessonId: string,
  input: NoteBodyInput,
): Promise<UpsertNoteResult> {
  await loadLessonInCourseOrThrow(lessonId, input.courseId);
  const existing = await findNoteByUserAndLesson(userId, lessonId);
  if (existing !== null) {
    existing.content = input.content;
    const saved = await saveNote(existing);
    return { note: toLessonNoteView(saved), created: false };
  }
  const created = await createNote({
    user: new mongoose.Types.ObjectId(userId),
    lesson: new mongoose.Types.ObjectId(lessonId),
    course: new mongoose.Types.ObjectId(input.courseId),
    content: input.content,
  });
  return { note: toLessonNoteView(created), created: true };
}

/** PUT /api/v1/notes/:noteId — update the caller's own note. */
export async function updateNote(
  userId: string,
  noteId: string,
  input: NoteContentInput,
): Promise<LessonNoteView> {
  const note = await loadOwnedNoteOrThrow(noteId, userId);
  note.content = input.content;
  const saved = await saveNote(note);
  return toLessonNoteView(saved);
}

/** DELETE /api/v1/notes/:noteId — delete the caller's own note. */
export async function deleteNote(userId: string, noteId: string): Promise<void> {
  const note = await loadOwnedNoteOrThrow(noteId, userId);
  await deleteNoteById(note.id as string);
}

/** Loads a lesson title for list views (null when the lesson is gone). */
async function loadLessonTitle(lessonId: string): Promise<string | undefined> {
  const lesson = await findLessonById(lessonId);
  return lesson === null ? undefined : lesson.title;
}

/** GET /api/v1/notes/my — the caller's own notes, newest first. */
export async function listMyNotes(
  userId: string,
  query: MyItemsListQuery,
): Promise<NoteListView> {
  const pagination = buildPaginationParams(query.page, query.limit);
  const [notes, totalItems] = await Promise.all([
    listNotesForUser(userId, pagination.skip, pagination.limit),
    countNotesForUser(userId),
  ]);
  const views: LessonNoteView[] = [];
  for (const note of notes) {
    views.push(toLessonNoteView(note, await loadLessonTitle(note.lesson.toString())));
  }
  return {
    notes: views,
    pagination: buildPaginationMeta(totalItems, pagination),
  };
}

/**
 * POST /api/v1/lessons/:lessonId/bookmarks — bookmark a lesson.
 * Bookmarking twice is a 409.
 */
export async function addBookmark(
  userId: string,
  lessonId: string,
  courseId: string,
): Promise<LessonBookmarkView> {
  await loadLessonInCourseOrThrow(lessonId, courseId);
  const existing = await findBookmarkByUserAndLesson(userId, lessonId);
  if (existing !== null) {
    throw conflictError('This lesson is already bookmarked');
  }
  const bookmark = await createBookmark({
    user: new mongoose.Types.ObjectId(userId),
    lesson: new mongoose.Types.ObjectId(lessonId),
    course: new mongoose.Types.ObjectId(courseId),
  });
  return toLessonBookmarkView(bookmark);
}

/** DELETE /api/v1/lessons/:lessonId/bookmarks — remove the caller's bookmark. */
export async function removeBookmark(userId: string, lessonId: string): Promise<void> {
  const bookmark = await findBookmarkByUserAndLesson(
    userId,
    assertObjectId(lessonId, 'Lesson'),
  );
  if (bookmark === null) {
    throw notFoundError('Bookmark');
  }
  await deleteBookmarkById(bookmark.id as string);
}

/** GET /api/v1/lessons/:lessonId/bookmarks — whether the caller bookmarked it. */
export async function getBookmarkStatus(
  userId: string,
  lessonId: string,
): Promise<{ bookmarked: boolean; bookmark: LessonBookmarkView | null }> {
  const bookmark = await findBookmarkByUserAndLesson(
    userId,
    assertObjectId(lessonId, 'Lesson'),
  );
  if (bookmark === null) {
    return { bookmarked: false, bookmark: null };
  }
  return { bookmarked: true, bookmark: toLessonBookmarkView(bookmark) };
}

/** GET /api/v1/bookmarks/my — the caller's own bookmarks, newest first. */
export async function listMyBookmarks(
  userId: string,
  query: MyItemsListQuery,
): Promise<BookmarkListView> {
  const pagination = buildPaginationParams(query.page, query.limit);
  const [bookmarks, totalItems] = await Promise.all([
    listBookmarksForUser(userId, pagination.skip, pagination.limit),
    countBookmarksForUser(userId),
  ]);
  const views: LessonBookmarkView[] = [];
  for (const bookmark of bookmarks) {
    views.push(
      toLessonBookmarkView(bookmark, await loadLessonTitle(bookmark.lesson.toString())),
    );
  }
  return {
    bookmarks: views,
    pagination: buildPaginationMeta(totalItems, pagination),
  };
}
