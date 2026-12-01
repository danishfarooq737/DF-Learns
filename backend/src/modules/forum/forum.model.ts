import mongoose, { type HydratedDocument, Schema } from 'mongoose';

/**
 * Discussion forum (engagement group). One thread per question or
 * discussion inside a course; posts are the answers / discussion
 * messages inside a thread. A post with no parentPost is a top-level
 * answer; a post with a parentPost is a reply to that post.
 * A locked thread accepts no new posts or replies.
 */
export interface ForumThreadAttributes {
  course: mongoose.Types.ObjectId;
  author: mongoose.Types.ObjectId;
  title: string;
  body: string;
  isLocked: boolean;
}

export interface ForumThreadDocument extends ForumThreadAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type ForumThreadModel = mongoose.Model<ForumThreadDocument>;

export interface ForumPostAttributes {
  thread: mongoose.Types.ObjectId;
  course: mongoose.Types.ObjectId;
  author: mongoose.Types.ObjectId;
  body: string;
  parentPost: mongoose.Types.ObjectId | null;
}

export interface ForumPostDocument extends ForumPostAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type ForumPostModel = mongoose.Model<ForumPostDocument>;

/** The public shape of a thread, with its author and reply count. */
export interface ForumThreadView {
  id: string;
  courseId: string;
  title: string;
  body: string;
  author: { id: string; name: string };
  isLocked: boolean;
  replyCount: number;
  createdAt: string;
  updatedAt: string;
}

/** The public shape of a post (answer or reply). */
export interface ForumPostView {
  id: string;
  threadId: string;
  author: { id: string; name: string };
  body: string;
  parentPostId: string | null;
  createdAt: string;
  updatedAt: string;
}

const forumThreadSchema = new Schema<ForumThreadDocument, ForumThreadModel>(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    body: { type: String, required: true, trim: true, maxlength: 10000 },
    isLocked: { type: Boolean, required: true, default: false },
  },
  { timestamps: true },
);

/** A course's threads, newest first. */
forumThreadSchema.index({ course: 1, createdAt: -1 });

export type ForumThreadHydratedDocument = HydratedDocument<ForumThreadDocument>;

export const ForumThreadModel: ForumThreadModel =
  (mongoose.models.ForumThread as ForumThreadModel | undefined) ??
  mongoose.model<ForumThreadDocument, ForumThreadModel>('ForumThread', forumThreadSchema);

const forumPostSchema = new Schema<ForumPostDocument, ForumPostModel>(
  {
    thread: { type: Schema.Types.ObjectId, ref: 'ForumThread', required: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    body: { type: String, required: true, trim: true, maxlength: 10000 },
    parentPost: { type: Schema.Types.ObjectId, ref: 'ForumPost', default: null },
  },
  { timestamps: true },
);

/** A thread's posts, oldest first (reading order). */
forumPostSchema.index({ thread: 1, createdAt: 1 });

export type ForumPostHydratedDocument = HydratedDocument<ForumPostDocument>;

export const ForumPostModel: ForumPostModel =
  (mongoose.models.ForumPost as ForumPostModel | undefined) ??
  mongoose.model<ForumPostDocument, ForumPostModel>('ForumPost', forumPostSchema);

/** Converts a thread document into its public shape. */
export function toForumThreadView(
  thread: ForumThreadDocument,
  authorName: string,
  replyCount: number,
): ForumThreadView {
  return {
    id: thread.id as string,
    courseId: thread.course.toString(),
    title: thread.title,
    body: thread.body,
    author: { id: thread.author.toString(), name: authorName },
    isLocked: thread.isLocked,
    replyCount,
    createdAt: thread.createdAt.toISOString(),
    updatedAt: thread.updatedAt.toISOString(),
  };
}

/** Converts a post document into its public shape. */
export function toForumPostView(
  post: ForumPostDocument,
  authorName: string,
): ForumPostView {
  return {
    id: post.id as string,
    threadId: post.thread.toString(),
    author: { id: post.author.toString(), name: authorName },
    body: post.body,
    parentPostId: post.parentPost === null ? null : post.parentPost.toString(),
    createdAt: post.createdAt.toISOString(),
    updatedAt: post.updatedAt.toISOString(),
  };
}
