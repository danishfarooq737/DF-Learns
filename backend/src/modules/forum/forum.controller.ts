import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import {
  createPost as createPostService,
  createThread as createThreadService,
  deletePost as deletePostService,
  deleteThread as deleteThreadService,
  getThread as getThreadService,
  listThreads as listThreadsService,
  setThreadLocked as setThreadLockedService,
  type ForumViewer,
} from './forum.service';
import type {
  CourseIdParams,
  CreatePostInput,
  CreateThreadInput,
  ForumPostListQuery,
  ForumThreadListQuery,
  LockThreadInput,
  PostParams,
  ThreadParams,
} from './forum.validators';

/** The viewer for access checks: the authenticated user. */
function viewerFrom(request: Request): ForumViewer {
  const user = request.user as AuthenticatedUser;
  return { id: user.id, role: user.role };
}

/** GET /courses/:courseId/forum/threads — the course's threads, newest first. */
export async function listThreads(request: Request, response: Response): Promise<void> {
  const { courseId } = request.validatedParams as CourseIdParams;
  const query = request.validatedQuery as ForumThreadListQuery;
  const result = await listThreadsService(courseId, viewerFrom(request), query);
  sendSuccess(response, 200, result, 'Threads retrieved');
}

/** POST /courses/:courseId/forum/threads — start a thread. */
export async function createThread(request: Request, response: Response): Promise<void> {
  const { courseId } = request.validatedParams as CourseIdParams;
  const input = request.body as CreateThreadInput;
  const result = await createThreadService(courseId, viewerFrom(request), input);
  sendSuccess(response, 201, { thread: result }, 'Thread created');
}

/** GET /courses/:courseId/forum/threads/:threadId — one thread with its posts. */
export async function getThread(request: Request, response: Response): Promise<void> {
  const { courseId, threadId } = request.validatedParams as ThreadParams;
  const query = request.validatedQuery as ForumPostListQuery;
  const result = await getThreadService(courseId, threadId, viewerFrom(request), query);
  sendSuccess(response, 200, result, 'Thread retrieved');
}

/** POST /courses/:courseId/forum/threads/:threadId/posts — answer or reply. */
export async function createPost(request: Request, response: Response): Promise<void> {
  const { courseId, threadId } = request.validatedParams as ThreadParams;
  const input = request.body as CreatePostInput;
  const result = await createPostService(courseId, threadId, viewerFrom(request), input);
  sendSuccess(response, 201, { post: result }, 'Post created');
}

/** DELETE /courses/:courseId/forum/threads/:threadId — author, instructor or admin. */
export async function deleteThread(request: Request, response: Response): Promise<void> {
  const { courseId, threadId } = request.validatedParams as ThreadParams;
  await deleteThreadService(courseId, threadId, viewerFrom(request));
  sendSuccess(response, 200, {}, 'Thread deleted');
}

/** DELETE /courses/:courseId/forum/threads/:threadId/posts/:postId. */
export async function deletePost(request: Request, response: Response): Promise<void> {
  const { courseId, threadId, postId } = request.validatedParams as PostParams;
  await deletePostService(courseId, threadId, postId, viewerFrom(request));
  sendSuccess(response, 200, {}, 'Post deleted');
}

/** POST /courses/:courseId/forum/threads/:threadId/lock — instructor or admin only. */
export async function setThreadLocked(request: Request, response: Response): Promise<void> {
  const { courseId, threadId } = request.validatedParams as ThreadParams;
  const input = request.body as LockThreadInput;
  const result = await setThreadLockedService(
    courseId,
    threadId,
    viewerFrom(request),
    input.isLocked,
  );
  sendSuccess(response, 200, { thread: result }, 'Thread lock updated');
}
