import { apiRequest } from '@/lib/api-client';
import type {
  LessonBookmark,
  LessonBookmarkListResponse,
  LessonNote,
  LessonNoteListResponse,
} from '@/types/api';

/** GET /api/v1/lessons/:lessonId/notes — the caller's own note for one lesson. */
export async function getLessonNote(
  lessonId: string,
): Promise<{ note: LessonNote }> {
  return apiRequest<{ note: LessonNote }>(`/lessons/${lessonId}/notes`);
}

/** POST /api/v1/lessons/:lessonId/notes — write or replace the note for a lesson. */
export async function saveLessonNote(
  lessonId: string,
  courseId: string,
  content: string,
): Promise<{ note: LessonNote }> {
  return apiRequest<{ note: LessonNote }>(`/lessons/${lessonId}/notes`, {
    method: 'POST',
    body: JSON.stringify({ content, courseId }),
  });
}

/** PUT /api/v1/notes/:noteId — update the caller's own note. */
export async function updateLessonNote(
  noteId: string,
  content: string,
): Promise<{ note: LessonNote }> {
  return apiRequest<{ note: LessonNote }>(`/notes/${noteId}`, {
    method: 'PUT',
    body: JSON.stringify({ content }),
  });
}

/** DELETE /api/v1/notes/:noteId — delete the caller's own note. */
export async function deleteLessonNote(noteId: string): Promise<void> {
  await apiRequest<Record<string, never>>(`/notes/${noteId}`, { method: 'DELETE' });
}

/** GET /api/v1/notes/my — the caller's own notes, newest first. */
export async function listMyNotes(): Promise<LessonNoteListResponse> {
  return apiRequest<LessonNoteListResponse>('/notes/my');
}

/** GET /api/v1/lessons/:lessonId/bookmarks — whether the caller bookmarked it. */
export async function getBookmarkStatus(
  lessonId: string,
): Promise<{ bookmarked: boolean; bookmark: LessonBookmark | null }> {
  return apiRequest<{ bookmarked: boolean; bookmark: LessonBookmark | null }>(
    `/lessons/${lessonId}/bookmarks`,
  );
}

/** POST /api/v1/lessons/:lessonId/bookmarks — bookmark a lesson. */
export async function addBookmark(
  lessonId: string,
  courseId: string,
): Promise<{ bookmark: LessonBookmark }> {
  return apiRequest<{ bookmark: LessonBookmark }>(`/lessons/${lessonId}/bookmarks`, {
    method: 'POST',
    body: JSON.stringify({ courseId }),
  });
}

/** DELETE /api/v1/lessons/:lessonId/bookmarks — remove the caller's bookmark. */
export async function removeBookmark(lessonId: string): Promise<void> {
  await apiRequest<Record<string, never>>(`/lessons/${lessonId}/bookmarks`, {
    method: 'DELETE',
  });
}

/** GET /api/v1/bookmarks/my — the caller's own bookmarks, newest first. */
export async function listMyBookmarks(): Promise<LessonBookmarkListResponse> {
  return apiRequest<LessonBookmarkListResponse>('/bookmarks/my');
}
