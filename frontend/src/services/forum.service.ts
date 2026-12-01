import { apiRequest } from '@/lib/api-client';
import type {
  ForumPost,
  ForumThread,
  ForumThreadDetailResponse,
  ForumThreadListResponse,
} from '@/types/api';

/** GET /api/v1/courses/:courseId/forum/threads — the course's threads, newest first. */
export async function listCourseThreads(courseId: string): Promise<ForumThreadListResponse> {
  return apiRequest<ForumThreadListResponse>(`/courses/${courseId}/forum/threads`);
}

/** POST /api/v1/courses/:courseId/forum/threads — start a thread. */
export async function createCourseThread(
  courseId: string,
  input: { title: string; body: string },
): Promise<{ thread: ForumThread }> {
  return apiRequest<{ thread: ForumThread }>(`/courses/${courseId}/forum/threads`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** GET /api/v1/courses/:courseId/forum/threads/:threadId — one thread with its posts. */
export async function getCourseThread(
  courseId: string,
  threadId: string,
): Promise<ForumThreadDetailResponse> {
  return apiRequest<ForumThreadDetailResponse>(
    `/courses/${courseId}/forum/threads/${threadId}`,
  );
}

/** POST /api/v1/courses/:courseId/forum/threads/:threadId/posts — answer or reply. */
export async function createThreadPost(
  courseId: string,
  threadId: string,
  input: { body: string; parentPostId?: string },
): Promise<{ post: ForumPost }> {
  return apiRequest<{ post: ForumPost }>(
    `/courses/${courseId}/forum/threads/${threadId}/posts`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

/** DELETE /api/v1/courses/:courseId/forum/threads/:threadId — author, instructor or admin. */
export async function deleteCourseThread(courseId: string, threadId: string): Promise<void> {
  await apiRequest<Record<string, never>>(`/courses/${courseId}/forum/threads/${threadId}`, {
    method: 'DELETE',
  });
}

/** DELETE /api/v1/courses/:courseId/forum/threads/:threadId/posts/:postId. */
export async function deleteThreadPost(
  courseId: string,
  threadId: string,
  postId: string,
): Promise<void> {
  await apiRequest<Record<string, never>>(
    `/courses/${courseId}/forum/threads/${threadId}/posts/${postId}`,
    { method: 'DELETE' },
  );
}

/** POST /api/v1/courses/:courseId/forum/threads/:threadId/lock — instructor or admin only. */
export async function setThreadLocked(
  courseId: string,
  threadId: string,
  isLocked: boolean,
): Promise<{ thread: ForumThread }> {
  return apiRequest<{ thread: ForumThread }>(
    `/courses/${courseId}/forum/threads/${threadId}/lock`,
    { method: 'POST', body: JSON.stringify({ isLocked }) },
  );
}
