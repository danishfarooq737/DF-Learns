import mongoose, { type HydratedDocument, Schema } from 'mongoose';

export const COURSE_STATUSES = ['draft', 'submitted', 'approved', 'published', 'archived'] as const;

export type CourseStatus = (typeof COURSE_STATUSES)[number];

export const COURSE_DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const;

export type CourseDifficulty = (typeof COURSE_DIFFICULTIES)[number];

/**
 * Allowed status transitions (the approval workflow, enforced server-side):
 * - draft → submitted (instructor submits) or archived
 * - submitted → approved (admin), draft (admin rejects, with a reason) or archived
 * - approved → published (instructor publishes) or archived
 * - published → draft (instructor unpublishes) or archived
 * - archived is terminal — archiving is the safe alternative to deletion.
 * Any transition not listed here is rejected with 400.
 */
export const COURSE_TRANSITIONS: Readonly<Record<CourseStatus, readonly CourseStatus[]>> = {
  draft: ['submitted', 'archived'],
  submitted: ['approved', 'draft', 'archived'],
  approved: ['published', 'archived'],
  published: ['draft', 'archived'],
  archived: [],
};

/** True when the status machine allows moving from `from` to `to`. */
export function isAllowedCourseTransition(from: CourseStatus, to: CourseStatus): boolean {
  return COURSE_TRANSITIONS[from].includes(to);
}

export interface CourseAttributes {
  title: string;
  slug: string;
  description: string;
  thumbnailUrl?: string | undefined;
  category: mongoose.Types.ObjectId;
  instructor: mongoose.Types.ObjectId;
  difficulty: CourseDifficulty;
  language: string;
  learningObjectives: string[];
  prerequisites: string[];
  tags: string[];
  /** Price in USD cents is overkill for this app; price is a plain number, 0 = free. */
  price: number;
  status: CourseStatus;
  /** Set by the admin when a submitted course is rejected. */
  rejectionReason?: string | undefined;
  rejectedAt?: Date | undefined;
}

export interface CourseDocument extends CourseAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type CourseModel = mongoose.Model<CourseDocument>;

/** The public shape of a course (list + detail). */
export interface CourseView {
  id: string;
  title: string;
  slug: string;
  description: string;
  thumbnailUrl?: string;
  category: { id: string; name: string; slug: string };
  instructor: { id: string; name: string; avatarUrl?: string; bio?: string };
  difficulty: CourseDifficulty;
  language: string;
  learningObjectives: string[];
  prerequisites: string[];
  tags: string[];
  price: number;
  isFree: boolean;
  status: CourseStatus;
  lessonCount: number;
  sectionCount: number;
  totalDurationSeconds: number;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

const courseSchema = new Schema<CourseDocument, CourseModel>(
  {
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 150 },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 5000 },
    thumbnailUrl: { type: String, required: false, trim: true },
    category: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
    instructor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    difficulty: { type: String, enum: COURSE_DIFFICULTIES, default: 'beginner', required: true },
    language: { type: String, required: true, trim: true, maxlength: 50, default: 'English' },
    learningObjectives: { type: [String], required: true, default: [] },
    prerequisites: { type: [String], required: true, default: [] },
    tags: { type: [String], required: true, default: [] },
    price: { type: Number, required: true, min: 0, default: 0 },
    status: { type: String, enum: COURSE_STATUSES, default: 'draft', required: true },
    rejectionReason: { type: String, required: false, trim: true, maxlength: 1000 },
    rejectedAt: { type: Date, required: false },
  },
  { timestamps: true },
);

/** Full-text search over title + description for the public catalog. */
courseSchema.index({ title: 'text', description: 'text' });
/** Unique public URL identifier. */
courseSchema.index({ slug: 1 }, { unique: true });
/** Catalog listing: newest published first, filtered by category/difficulty. */
courseSchema.index({ status: 1, createdAt: -1 });
courseSchema.index({ category: 1, status: 1 });
courseSchema.index({ difficulty: 1, status: 1 });
/** Instructor's own course list. */
courseSchema.index({ instructor: 1, createdAt: -1 });

export type CourseHydratedDocument = HydratedDocument<CourseDocument>;

export const CourseModel: CourseModel =
  (mongoose.models.Course as CourseModel | undefined) ??
  mongoose.model<CourseDocument, CourseModel>('Course', courseSchema);

/**
 * A course document read with `.lean()` after populating `category` and
 * `instructor`. Lean reads return plain objects with `_id`, so the view
 * builder maps them to the public `id` shape here — in exactly one place.
 */
export interface LeanPopulatedCourse {
  _id: mongoose.Types.ObjectId;
  title: string;
  slug: string;
  description: string;
  thumbnailUrl?: string;
  category: { _id: mongoose.Types.ObjectId; name: string; slug: string };
  instructor: { _id: mongoose.Types.ObjectId; name: string; avatarUrl?: string; bio?: string };
  difficulty: CourseDifficulty;
  language: string;
  learningObjectives: string[];
  prerequisites: string[];
  tags: string[];
  price: number;
  status: CourseStatus;
  rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Converts a lean populated course into its public shape, attaching the
 * computed curriculum statistics (lesson/section counts, total duration).
 * The caller computes the stats from real lesson data.
 */
export function toCourseView(
  course: LeanPopulatedCourse,
  stats: { lessonCount: number; sectionCount: number; totalDurationSeconds: number },
): CourseView {
  const view: CourseView = {
    id: course._id.toString(),
    title: course.title,
    slug: course.slug,
    description: course.description,
    category: {
      id: course.category._id.toString(),
      name: course.category.name,
      slug: course.category.slug,
    },
    instructor: {
      id: course.instructor._id.toString(),
      name: course.instructor.name,
    },
    difficulty: course.difficulty,
    language: course.language,
    learningObjectives: course.learningObjectives,
    prerequisites: course.prerequisites,
    tags: course.tags,
    price: course.price,
    isFree: course.price === 0,
    status: course.status,
    lessonCount: stats.lessonCount,
    sectionCount: stats.sectionCount,
    totalDurationSeconds: stats.totalDurationSeconds,
    createdAt: course.createdAt.toISOString(),
    updatedAt: course.updatedAt.toISOString(),
  };
  if (course.thumbnailUrl !== undefined) {
    view.thumbnailUrl = course.thumbnailUrl;
  }
  if (course.instructor.avatarUrl !== undefined) {
    view.instructor.avatarUrl = course.instructor.avatarUrl;
  }
  if (course.instructor.bio !== undefined) {
    view.instructor.bio = course.instructor.bio;
  }
  if (course.rejectionReason !== undefined) {
    view.rejectionReason = course.rejectionReason;
  }
  return view;
}

/** Engagement numbers for one course (Sprint 8 admin list + analytics). */
export interface CourseEngagement {
  /** Active + completed enrollments (withdrawn never count as enrolled). */
  enrollmentCount: number;
  completedCount: number;
  /** Null when nobody is enrolled yet. */
  completionRate: number | null;
  /** Null when no attempt has been submitted yet. */
  averageQuizScore: number | null;
  /** Submitted + expired attempts across the course's quizzes. */
  quizAttempts: number;
}

/**
 * The admin course list shape: the public course view plus real
 * engagement numbers. The public catalog and instructor lists keep the
 * plain CourseView — engagement is an admin concern.
 */
export interface AdminCourseView extends CourseView {
  enrollmentCount: number;
  completedCount: number;
  completionRate: number | null;
  averageQuizScore: number | null;
  quizAttempts: number;
}

/** Converts a lean populated course into the admin list shape. */
export function toAdminCourseView(
  course: LeanPopulatedCourse,
  stats: { lessonCount: number; sectionCount: number; totalDurationSeconds: number },
  engagement: CourseEngagement,
): AdminCourseView {
  return {
    ...toCourseView(course, stats),
    enrollmentCount: engagement.enrollmentCount,
    completedCount: engagement.completedCount,
    completionRate: engagement.completionRate,
    averageQuizScore: engagement.averageQuizScore,
    quizAttempts: engagement.quizAttempts,
  };
}
