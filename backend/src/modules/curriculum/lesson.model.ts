import mongoose, { type HydratedDocument, Schema } from 'mongoose';

/** Lesson content kinds (brief §6C). */
export const LESSON_TYPES = ['video', 'text', 'resource', 'external'] as const;

export type LessonType = (typeof LESSON_TYPES)[number];

/**
 * Hosts allowed for `video` lessons. Restricting embeds to known video
 * platforms prevents arbitrary iframes (XSS / clickjacking) and blocks
 * `javascript:` / `data:` schemes at the validation layer.
 */
export const ALLOWED_VIDEO_HOSTS: readonly string[] = [
  'youtube.com',
  'www.youtube.com',
  'youtu.be',
  'vimeo.com',
  'player.vimeo.com',
];

/** True when the host is the allowlisted host itself or one of its subdomains. */
export function isAllowedVideoHost(host: string): boolean {
  const normalizedHost = host.toLowerCase();
  return ALLOWED_VIDEO_HOSTS.some(
    (allowedHost) =>
      normalizedHost === allowedHost || normalizedHost.endsWith(`.${allowedHost}`),
  );
}

export interface LessonAttributes {
  course: mongoose.Types.ObjectId;
  section: mongoose.Types.ObjectId;
  title: string;
  description?: string | undefined;
  type: LessonType;
  /**
   * The lesson body: for `text` lessons this is the lesson text itself;
   * for `video` / `resource` / `external` it is the https URL of the
   * content. URLs are validated by the Zod validators before they reach
   * this model — never trust a raw string here.
   */
  content: string;
  /** Length in seconds (video runtime, or the estimated reading time for text). */
  durationSeconds: number;
  /** Position inside the section (0-based, dense). */
  order: number;
}

export interface LessonDocument extends LessonAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type LessonModel = mongoose.Model<LessonDocument>;

/** The public shape of a lesson. `content` is omitted from public previews. */
export interface LessonView {
  id: string;
  title: string;
  description?: string;
  type: LessonType;
  content?: string;
  durationSeconds: number;
  order: number;
  createdAt: string;
  updatedAt: string;
}

const lessonSchema = new Schema<LessonDocument, LessonModel>(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    section: { type: Schema.Types.ObjectId, ref: 'CourseSection', required: true },
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 150 },
    description: { type: String, required: false, trim: true, maxlength: 1000 },
    type: { type: String, enum: LESSON_TYPES, required: true },
    content: { type: String, required: true },
    durationSeconds: { type: Number, required: true, min: 0, max: 24 * 60 * 60 },
    order: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);

/** Lessons of one section, in order. */
lessonSchema.index({ section: 1, order: 1 }, { unique: true });
/** Course-wide lesson lookups (stats, deletion cascades). */
lessonSchema.index({ course: 1 });

export type LessonHydratedDocument = HydratedDocument<LessonDocument>;

export const LessonModel: LessonModel =
  (mongoose.models.Lesson as LessonModel | undefined) ??
  mongoose.model<LessonDocument, LessonModel>('Lesson', lessonSchema);

/**
 * Converts a lesson document into its public shape. Pass `includeContent`
 * only for the course owner / admin — the public curriculum preview
 * never carries video URLs or lesson text.
 */
export function toLessonView(
  lesson: LessonDocument,
  includeContent: boolean,
): LessonView {
  const view: LessonView = {
    id: lesson.id as string,
    title: lesson.title,
    type: lesson.type,
    durationSeconds: lesson.durationSeconds,
    order: lesson.order,
    createdAt: lesson.createdAt.toISOString(),
    updatedAt: lesson.updatedAt.toISOString(),
  };
  if (lesson.description !== undefined) {
    view.description = lesson.description;
  }
  if (includeContent) {
    view.content = lesson.content;
  }
  return view;
}
