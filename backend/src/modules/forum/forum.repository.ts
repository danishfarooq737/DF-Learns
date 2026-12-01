import mongoose from 'mongoose';
import {
  ForumPostModel,
  ForumThreadModel,
  type ForumPostAttributes,
  type ForumPostDocument,
  type ForumThreadAttributes,
  type ForumThreadDocument,
} from './forum.model';

export async function createThread(
  attributes: ForumThreadAttributes,
): Promise<ForumThreadDocument> {
  const thread = new ForumThreadModel(attributes);
  await thread.save();
  return thread;
}

export async function findThreadById(threadId: string): Promise<ForumThreadDocument | null> {
  return ForumThreadModel.findById(threadId).exec();
}

/** A course's threads, newest first. */
export async function listThreadsForCourse(
  courseId: string,
  skip: number,
  limit: number,
): Promise<ForumThreadDocument[]> {
  return ForumThreadModel.find({ course: new mongoose.Types.ObjectId(courseId) })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .exec();
}

export async function countThreadsForCourse(courseId: string): Promise<number> {
  return ForumThreadModel.countDocuments({
    course: new mongoose.Types.ObjectId(courseId),
  }).exec();
}

export async function deleteThreadById(threadId: string): Promise<void> {
  await ForumThreadModel.deleteOne({ _id: threadId }).exec();
}

export async function createPost(attributes: ForumPostAttributes): Promise<ForumPostDocument> {
  const post = new ForumPostModel(attributes);
  await post.save();
  return post;
}

export async function findPostById(postId: string): Promise<ForumPostDocument | null> {
  return ForumPostModel.findById(postId).exec();
}

/** A thread's posts, oldest first (reading order). */
export async function listPostsForThread(
  threadId: string,
  skip: number,
  limit: number,
): Promise<ForumPostDocument[]> {
  return ForumPostModel.find({ thread: new mongoose.Types.ObjectId(threadId) })
    .sort({ createdAt: 1 })
    .skip(skip)
    .limit(limit)
    .exec();
}

export async function countPostsForThread(threadId: string): Promise<number> {
  return ForumPostModel.countDocuments({
    thread: new mongoose.Types.ObjectId(threadId),
  }).exec();
}

export async function countPostsForThreads(
  threadIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const threadId of threadIds) {
    counts.set(threadId, 0);
  }
  if (threadIds.length === 0) {
    return counts;
  }
  const rows = await ForumPostModel.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
    { $match: { thread: { $in: threadIds.map((id) => new mongoose.Types.ObjectId(id)) } } },
    { $group: { _id: '$thread', count: { $sum: 1 } } },
  ]).exec();
  for (const row of rows) {
    counts.set(row._id.toString(), row.count);
  }
  return counts;
}

export async function deletePostById(postId: string): Promise<void> {
  await ForumPostModel.deleteOne({ _id: postId }).exec();
}

/** Removes every post in a thread (used when the thread itself is deleted). */
export async function deletePostsForThread(threadId: string): Promise<void> {
  await ForumPostModel.deleteMany({ thread: new mongoose.Types.ObjectId(threadId) }).exec();
}
