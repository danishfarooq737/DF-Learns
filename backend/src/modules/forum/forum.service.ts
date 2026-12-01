import mongoose from 'mongoose';
import { conflictError, forbiddenError, notFoundError } from '../../utils/appError';
import { assertObjectId } from '../../utils/ids';
import {
  buildPaginationMeta,
  buildPaginationParams,
  type PaginationMeta,
} from '../../utils/pagination';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import type { CourseDocument } from '../courses/course.model';
import { findCourseById } from '../courses/course.repository';
import { findEnrollmentByStudentAndCourse } from '../enrollments/enrollment.repository';
import { findUserById } from '../users/user.repository';
import {
  toForumPostView,
  toForumThreadView,
  type ForumPostDocument,
  type ForumPostView,
  type ForumThreadDocument,
  type ForumThreadView,
} from './forum.model';
import {
  countPostsForThread,
  countPostsForThreads,
  countThreadsForCourse,
  createPost as createPostRecord,
  createThread as createThreadRecord,
  deletePostById,
  deletePostsForThread,
  deleteThreadById,
  findPostById,
  findThreadById,
  listPostsForThread,
  listThreadsForCourse,
} from './forum.repository';
import type {
  CreatePostInput,
  CreateThreadInput,
  ForumPostListQuery,
  ForumThreadListQuery,
} from './forum.validators';

/** A viewer: the authenticated user. Forum routes always authenticate. */
export type ForumViewer = Pick<AuthenticatedUser, 'id' | 'role'>;

export interface ForumThreadListView {
  threads: ForumThreadView[];
  pagination: PaginationMeta;
}

export interface ForumPostListView {
  thread: ForumThreadView;
  posts: ForumPostView[];
  pagination: PaginationMeta;
}

/** Loads a course document or 404s. Invalid ids are 404s, never 500s. */
async function loadCourseOrThrow(courseId: string): Promise<CourseDocument> {
  const course = await findCourseById(assertObjectId(courseId, 'Course'));
  if (course === null) {
    throw notFoundError('Course');
  }
  return course;
}

/** True when the viewer is the course instructor or an admin. */
function isCourseInstructorOrAdmin(course: CourseDocument, viewer: ForumViewer): boolean {
  return viewer.role === 'admin' || course.instructor.toString() === viewer.id;
}

/** True when the viewer has an active or completed enrollment in the course. */
async function hasLearningAccess(courseId: string, viewer: ForumViewer): Promise<boolean> {
  if (viewer.role !== 'student') {
    return false;
  }
  const enrollment = await findEnrollmentByStudentAndCourse(viewer.id, courseId);
  return (
    enrollment !== null && (enrollment.status === 'active' || enrollment.status === 'completed')
  );
}

/**
 * Forum access: the course instructor, an admin, or an enrolled
 * student (active or completed). Anyone else gets 403 — a stranger
 * cannot read or post in a course's forum.
 */
async function assertForumAccess(course: CourseDocument, viewer: ForumViewer): Promise<void> {
  if (isCourseInstructorOrAdmin(course, viewer)) {
    return;
  }
  const enrolled = await hasLearningAccess(course.id as string, viewer);
  if (!enrolled) {
    throw forbiddenError('Enroll in this course to use its forum');
  }
}

/** Loads a thread and checks it belongs to the course, or 404s. */
async function loadThreadOrThrow(
  courseId: string,
  threadId: string,
): Promise<ForumThreadDocument> {
  const thread = await findThreadById(assertObjectId(threadId, 'Thread'));
  if (thread === null || thread.course.toString() !== courseId) {
    throw notFoundError('Thread');
  }
  return thread;
}

/** Loads the display name for one author id. */
async function loadAuthorName(authorId: string): Promise<string> {
  const author = await findUserById(authorId);
  return author === null ? 'Unknown user' : author.name;
}

/** Builds the public view for one thread, with its reply count. */
async function buildThreadView(thread: ForumThreadDocument): Promise<ForumThreadView> {
  const [authorName, replyCount] = await Promise.all([
    loadAuthorName(thread.author.toString()),
    countPostsForThread(thread.id as string),
  ]);
  return toForumThreadView(thread, authorName, replyCount);
}

/** Builds the public view for one post. */
async function buildPostView(post: ForumPostDocument): Promise<ForumPostView> {
  const authorName = await loadAuthorName(post.author.toString());
  return toForumPostView(post, authorName);
}

/**
 * GET /courses/:courseId/forum/threads — the course's threads, newest
 * first, each with its reply count.
 */
export async function listThreads(
  courseId: string,
  viewer: ForumViewer,
  query: ForumThreadListQuery,
): Promise<ForumThreadListView> {
  const course = await loadCourseOrThrow(courseId);
  await assertForumAccess(course, viewer);
  const pagination = buildPaginationParams(query.page, query.limit);
  const [threads, totalItems] = await Promise.all([
    listThreadsForCourse(courseId, pagination.skip, pagination.limit),
    countThreadsForCourse(courseId),
  ]);
  const replyCounts = await countPostsForThreads(
    threads.map((thread) => thread.id as string),
  );
  const views: ForumThreadView[] = [];
  for (const thread of threads) {
    const authorName = await loadAuthorName(thread.author.toString());
    views.push(
      toForumThreadView(
        thread,
        authorName,
        replyCounts.get(thread.id as string) ?? 0,
      ),
    );
  }
  return { threads: views, pagination: buildPaginationMeta(totalItems, pagination) };
}

/**
 * POST /courses/:courseId/forum/threads — start a thread. Any forum
 * member (enrolled student, instructor, admin) may ask.
 */
export async function createThread(
  courseId: string,
  viewer: ForumViewer,
  input: CreateThreadInput,
): Promise<ForumThreadView> {
  const course = await loadCourseOrThrow(courseId);
  await assertForumAccess(course, viewer);
  const thread = await createThreadRecord({
    course: new mongoose.Types.ObjectId(courseId),
    author: new mongoose.Types.ObjectId(viewer.id),
    title: input.title,
    body: input.body,
    isLocked: false,
  });
  return buildThreadView(thread);
}

/**
 * GET /courses/:courseId/forum/threads/:threadId — one thread with its
 * posts, oldest first (reading order).
 */
export async function getThread(
  courseId: string,
  threadId: string,
  viewer: ForumViewer,
  query: ForumPostListQuery,
): Promise<ForumPostListView> {
  const course = await loadCourseOrThrow(courseId);
  await assertForumAccess(course, viewer);
  const thread = await loadThreadOrThrow(courseId, threadId);
  const pagination = buildPaginationParams(query.page, query.limit);
  const [posts, totalItems] = await Promise.all([
    listPostsForThread(threadId, pagination.skip, pagination.limit),
    countPostsForThread(threadId),
  ]);
  const views: ForumPostView[] = [];
  for (const post of posts) {
    views.push(await buildPostView(post));
  }
  return {
    thread: await buildThreadView(thread),
    posts: views,
    pagination: buildPaginationMeta(totalItems, pagination),
  };
}

/**
 * POST /courses/:courseId/forum/threads/:threadId/posts — answer a
 * thread, or reply to one post (parentPostId). A locked thread accepts
 * nothing new (409).
 */
export async function createPost(
  courseId: string,
  threadId: string,
  viewer: ForumViewer,
  input: CreatePostInput,
): Promise<ForumPostView> {
  const course = await loadCourseOrThrow(courseId);
  await assertForumAccess(course, viewer);
  const thread = await loadThreadOrThrow(courseId, threadId);
  if (thread.isLocked) {
    throw conflictError('This thread is locked — no new posts or replies can be added');
  }
  let parentPostId: mongoose.Types.ObjectId | null = null;
  if (input.parentPostId !== undefined) {
    const parentPost = await findPostById(input.parentPostId);
    if (parentPost === null || parentPost.thread.toString() !== threadId) {
      throw notFoundError('Post');
    }
    parentPostId = parentPost._id;
  }
  const post = await createPostRecord({
    thread: new mongoose.Types.ObjectId(threadId),
    course: new mongoose.Types.ObjectId(courseId),
    author: new mongoose.Types.ObjectId(viewer.id),
    body: input.body,
    parentPost: parentPostId,
  });
  return buildPostView(post);
}

/** True when the viewer may moderate: the course instructor or an admin. */
function isModerator(course: CourseDocument, viewer: ForumViewer): boolean {
  return isCourseInstructorOrAdmin(course, viewer);
}

/**
 * DELETE /courses/:courseId/forum/threads/:threadId — the thread's
 * author, the course instructor, or an admin. Deleting a thread also
 * removes its posts. Anyone else gets 403.
 */
export async function deleteThread(
  courseId: string,
  threadId: string,
  viewer: ForumViewer,
): Promise<void> {
  const course = await loadCourseOrThrow(courseId);
  const thread = await loadThreadOrThrow(courseId, threadId);
  const isAuthor = thread.author.toString() === viewer.id;
  if (!isAuthor && !isModerator(course, viewer)) {
    throw forbiddenError('You do not have permission to perform this action');
  }
  await deletePostsForThread(threadId);
  await deleteThreadById(threadId);
}

/**
 * DELETE /courses/:courseId/forum/threads/:threadId/posts/:postId —
 * the post's author, the course instructor, or an admin. Anyone else
 * gets 403.
 */
export async function deletePost(
  courseId: string,
  threadId: string,
  postId: string,
  viewer: ForumViewer,
): Promise<void> {
  const course = await loadCourseOrThrow(courseId);
  const thread = await loadThreadOrThrow(courseId, threadId);
  const post = await findPostById(assertObjectId(postId, 'Post'));
  if (post === null || post.thread.toString() !== thread.id) {
    throw notFoundError('Post');
  }
  const isAuthor = post.author.toString() === viewer.id;
  if (!isAuthor && !isModerator(course, viewer)) {
    throw forbiddenError('You do not have permission to perform this action');
  }
  await deletePostById(postId);
}

/**
 * POST /courses/:courseId/forum/threads/:threadId/lock — lock or
 * unlock a thread. Instructor (course owner) or admin only.
 */
export async function setThreadLocked(
  courseId: string,
  threadId: string,
  viewer: ForumViewer,
  isLocked: boolean,
): Promise<ForumThreadView> {
  const course = await loadCourseOrThrow(courseId);
  if (!isModerator(course, viewer)) {
    throw forbiddenError('You do not have permission to perform this action');
  }
  const thread = await loadThreadOrThrow(courseId, threadId);
  thread.isLocked = isLocked;
  await thread.save();
  return buildThreadView(thread);
}
