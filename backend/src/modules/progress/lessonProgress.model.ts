import mongoose, { type HydratedDocument, Schema } from 'mongoose';

/** Per-lesson progress states (brief §6D). */
export const LESSON_PROGRESS_STATUSES = ['not_started', 'in_progress', 'completed'] as const;

export type LessonProgressStatus = (typeof LESSON_PROGRESS_STATUSES)[number];

export interface LessonProgressAttributes {
  enrollment: mongoose.Types.ObjectId;
  lesson: mongoose.Types.ObjectId;
  status: LessonProgressStatus;
  /** Set when the lesson is completed; cleared if it is un-completed. */
  completedAt?: Date | undefined;
  /** Resume point in seconds for video lessons (0 = start). */
  lastPositionSeconds: number;
}

export interface LessonProgressDocument
  extends LessonProgressAttributes,
    mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type LessonProgressModel = mongoose.Model<LessonProgressDocument>;

/** The public shape of one lesson's progress. */
export interface LessonProgressView {
  lessonId: string;
  status: LessonProgressStatus;
  completedAt?: string;
  lastPositionSeconds: number;
  createdAt: string;
  updatedAt: string;
}

const lessonProgressSchema = new Schema<LessonProgressDocument, LessonProgressModel>(
  {
    enrollment: { type: Schema.Types.ObjectId, ref: 'Enrollment', required: true },
    lesson: { type: Schema.Types.ObjectId, ref: 'Lesson', required: true },
    status: {
      type: String,
      enum: LESSON_PROGRESS_STATUSES,
      default: 'not_started',
      required: true,
    },
    completedAt: { type: Date, required: false },
    lastPositionSeconds: { type: Number, required: true, min: 0, max: 24 * 60 * 60, default: 0 },
  },
  { timestamps: true },
);

/** One progress row per enrollment per lesson — enforced at the DB level. */
lessonProgressSchema.index({ enrollment: 1, lesson: 1 }, { unique: true });
/** All progress rows of one enrollment (the course-progress read). */
lessonProgressSchema.index({ enrollment: 1 });

export type LessonProgressHydratedDocument = HydratedDocument<LessonProgressDocument>;

export const LessonProgressModel: LessonProgressModel =
  (mongoose.models.LessonProgress as LessonProgressModel | undefined) ??
  mongoose.model<LessonProgressDocument, LessonProgressModel>(
    'LessonProgress',
    lessonProgressSchema,
  );

/** Converts a progress document into its public shape. */
export function toLessonProgressView(progress: LessonProgressDocument): LessonProgressView {
  const view: LessonProgressView = {
    lessonId: progress.lesson.toString(),
    status: progress.status,
    lastPositionSeconds: progress.lastPositionSeconds,
    createdAt: progress.createdAt.toISOString(),
    updatedAt: progress.updatedAt.toISOString(),
  };
  if (progress.completedAt !== undefined) {
    view.completedAt = progress.completedAt.toISOString();
  }
  return view;
}
