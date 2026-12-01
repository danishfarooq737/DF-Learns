import mongoose, { type HydratedDocument, Schema } from 'mongoose';

/**
 * Notes & bookmarks (engagement group). Both are per-user private:
 * a note or bookmark belongs to exactly one user, and every read or
 * write is scoped to the caller — another user can never see, edit or
 * delete them. One note per (user, lesson); one bookmark per
 * (user, lesson).
 */
export interface LessonNoteAttributes {
  user: mongoose.Types.ObjectId;
  lesson: mongoose.Types.ObjectId;
  course: mongoose.Types.ObjectId;
  content: string;
}

export interface LessonNoteDocument extends LessonNoteAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type LessonNoteModel = mongoose.Model<LessonNoteDocument>;

export interface LessonBookmarkAttributes {
  user: mongoose.Types.ObjectId;
  lesson: mongoose.Types.ObjectId;
  course: mongoose.Types.ObjectId;
}

export interface LessonBookmarkDocument extends LessonBookmarkAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type LessonBookmarkModel = mongoose.Model<LessonBookmarkDocument>;

/** The public shape of a personal lesson note. */
export interface LessonNoteView {
  id: string;
  lessonId: string;
  lessonTitle?: string;
  courseId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

/** The public shape of a lesson bookmark. */
export interface LessonBookmarkView {
  id: string;
  lessonId: string;
  lessonTitle?: string;
  courseId: string;
  createdAt: string;
}

const lessonNoteSchema = new Schema<LessonNoteDocument, LessonNoteModel>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    lesson: { type: Schema.Types.ObjectId, ref: 'Lesson', required: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    content: { type: String, required: true, trim: true, maxlength: 20000 },
  },
  { timestamps: true },
);

/** One note per (user, lesson) — upserting replaces, never duplicates. */
lessonNoteSchema.index({ user: 1, lesson: 1 }, { unique: true });
/** A user's own notes, newest first. */
lessonNoteSchema.index({ user: 1, updatedAt: -1 });

export type LessonNoteHydratedDocument = HydratedDocument<LessonNoteDocument>;

export const LessonNoteModel: LessonNoteModel =
  (mongoose.models.LessonNote as LessonNoteModel | undefined) ??
  mongoose.model<LessonNoteDocument, LessonNoteModel>('LessonNote', lessonNoteSchema);

const lessonBookmarkSchema = new Schema<LessonBookmarkDocument, LessonBookmarkModel>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    lesson: { type: Schema.Types.ObjectId, ref: 'Lesson', required: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
  },
  { timestamps: true },
);

/** One bookmark per (user, lesson). */
lessonBookmarkSchema.index({ user: 1, lesson: 1 }, { unique: true });
/** A user's own bookmarks, newest first. */
lessonBookmarkSchema.index({ user: 1, createdAt: -1 });

export type LessonBookmarkHydratedDocument = HydratedDocument<LessonBookmarkDocument>;

export const LessonBookmarkModel: LessonBookmarkModel =
  (mongoose.models.LessonBookmark as LessonBookmarkModel | undefined) ??
  mongoose.model<LessonBookmarkDocument, LessonBookmarkModel>(
    'LessonBookmark',
    lessonBookmarkSchema,
  );

/** Converts a note document into its public shape. */
export function toLessonNoteView(
  note: LessonNoteDocument,
  lessonTitle?: string,
): LessonNoteView {
  return {
    id: note.id as string,
    lessonId: note.lesson.toString(),
    ...(lessonTitle === undefined ? {} : { lessonTitle }),
    courseId: note.course.toString(),
    content: note.content,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
  };
}

/** Converts a bookmark document into its public shape. */
export function toLessonBookmarkView(
  bookmark: LessonBookmarkDocument,
  lessonTitle?: string,
): LessonBookmarkView {
  return {
    id: bookmark.id as string,
    lessonId: bookmark.lesson.toString(),
    ...(lessonTitle === undefined ? {} : { lessonTitle }),
    courseId: bookmark.course.toString(),
    createdAt: bookmark.createdAt.toISOString(),
  };
}
