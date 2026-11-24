import mongoose, { type HydratedDocument, Schema } from 'mongoose';

/** What the stored summary was built from — shown to the reader for honesty. */
export const LESSON_SUMMARY_SOURCES = ['lesson-text', 'title-and-description'] as const;

export type LessonSummarySource = (typeof LESSON_SUMMARY_SOURCES)[number];

export interface LessonSummaryAttributes {
  lesson: mongoose.Types.ObjectId;
  course: mongoose.Types.ObjectId;
  summary: string;
  /**
   * 'lesson-text' — the full text of a text lesson was summarized.
   * 'title-and-description' — video/resource/external lessons have no
   * transcript, so only the title and description were summarized.
   */
  source: LessonSummarySource;
  /** Provider that produced the summary (e.g. "gemini", "stub"). */
  provider: string;
  /** Model that produced the summary (e.g. "gemini-3.5-flash-lite"). Named providerModel because Mongoose documents already have a `model` method. */
  providerModel: string;
  generatedAt: Date;
}

export interface LessonSummaryDocument extends LessonSummaryAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type LessonSummaryModel = mongoose.Model<LessonSummaryDocument>;

/** The public shape of a cached lesson summary. */
export interface LessonSummaryView {
  lessonId: string;
  courseId: string;
  /** Null when no summary has been generated yet for this lesson. */
  summary: string | null;
  generatedAt: string | null;
  source: LessonSummarySource | null;
  provider: string | null;
  providerModel: string | null;
}

const lessonSummarySchema = new Schema<LessonSummaryDocument, LessonSummaryModel>(
  {
    lesson: { type: Schema.Types.ObjectId, ref: 'Lesson', required: true, unique: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    summary: { type: String, required: true, trim: true, minlength: 1, maxlength: 5000 },
    source: { type: String, enum: LESSON_SUMMARY_SOURCES, required: true },
    provider: { type: String, required: true, trim: true, maxlength: 50 },
    providerModel: { type: String, required: true, trim: true, maxlength: 100 },
    generatedAt: { type: Date, required: true },
  },
  { timestamps: true },
);

/** One cached summary per lesson; course lookups for cleanup. */
lessonSummarySchema.index({ course: 1 });

export type LessonSummaryHydratedDocument = HydratedDocument<LessonSummaryDocument>;

export const LessonSummaryModel: LessonSummaryModel =
  (mongoose.models.LessonSummary as LessonSummaryModel | undefined) ??
  mongoose.model<LessonSummaryDocument, LessonSummaryModel>(
    'LessonSummary',
    lessonSummarySchema,
  );

/** Converts a stored summary into its public shape. */
export function toLessonSummaryView(summary: LessonSummaryDocument): LessonSummaryView {
  return {
    lessonId: summary.lesson.toString(),
    courseId: summary.course.toString(),
    summary: summary.summary,
    generatedAt: summary.generatedAt.toISOString(),
    source: summary.source,
    provider: summary.provider,
    providerModel: summary.providerModel,
  };
}

/** The empty view returned when no summary exists yet for a lesson. */
export function emptyLessonSummaryView(lessonId: string, courseId: string): LessonSummaryView {
  return {
    lessonId,
    courseId,
    summary: null,
    generatedAt: null,
    source: null,
    provider: null,
    providerModel: null,
  };
}
