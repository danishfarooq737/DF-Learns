import mongoose, { type HydratedDocument, Schema } from 'mongoose';

/**
 * Enrollment lifecycle (brief §6D):
 * - active: the student may access full lesson content and record progress.
 * - withdrawn: access is revoked (content 403s); the record stays so a
 *   re-enroll reactivates the SAME record instead of creating a duplicate.
 * - completed: derived server-side — set when every lesson of the course
 *   is completed (see the progress service), and back to active if a
 *   lesson is later un-completed.
 */
export const ENROLLMENT_STATUSES = ['active', 'withdrawn', 'completed'] as const;

export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];

export interface EnrollmentAttributes {
  student: mongoose.Types.ObjectId;
  course: mongoose.Types.ObjectId;
  status: EnrollmentStatus;
  enrolledAt: Date;
}

export interface EnrollmentDocument extends EnrollmentAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type EnrollmentModel = mongoose.Model<EnrollmentDocument>;

/** The public shape of an enrollment, with its course summary + progress. */
export interface EnrollmentView {
  id: string;
  student: { id: string; name: string; email: string };
  course: {
    id: string;
    title: string;
    slug: string;
    thumbnailUrl?: string;
    price: number;
    isFree: boolean;
    status: string;
  };
  status: EnrollmentStatus;
  enrolledAt: string;
  progressPercentage: number;
  completedLessons: number;
  totalLessons: number;
  /** First incomplete lesson (the continue-learning target), or null. */
  nextLesson: { id: string; title: string } | null;
  createdAt: string;
  updatedAt: string;
}

const enrollmentSchema = new Schema<EnrollmentDocument, EnrollmentModel>(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    status: { type: String, enum: ENROLLMENT_STATUSES, default: 'active', required: true },
    enrolledAt: { type: Date, required: true, default: () => new Date() },
  },
  { timestamps: true },
);

/**
 * One enrollment per student per course — enforced at the database
 * level, so a duplicate enrollment is impossible even under a race.
 * The collection name stays `enrollments`, which is what the Sprint 3
 * course-delete guard reads.
 */
enrollmentSchema.index({ student: 1, course: 1 }, { unique: true });
/** A student's own enrollment list, newest first. */
enrollmentSchema.index({ student: 1, enrolledAt: -1 });
/** A course's roster, for the instructor/admin list. */
enrollmentSchema.index({ course: 1, enrolledAt: -1 });

export type EnrollmentHydratedDocument = HydratedDocument<EnrollmentDocument>;

export const EnrollmentModel: EnrollmentModel =
  (mongoose.models.Enrollment as EnrollmentModel | undefined) ??
  mongoose.model<EnrollmentDocument, EnrollmentModel>('Enrollment', enrollmentSchema);

/** A lean enrollment with student + course populated (for view building). */
export interface LeanPopulatedEnrollment {
  _id: mongoose.Types.ObjectId;
  student: { _id: mongoose.Types.ObjectId; name: string; email: string };
  course: {
    _id: mongoose.Types.ObjectId;
    title: string;
    slug: string;
    thumbnailUrl?: string;
    price: number;
    status: string;
  };
  status: EnrollmentStatus;
  enrolledAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

/** Progress numbers attached to an enrollment view by the service. */
export interface EnrollmentProgress {
  progressPercentage: number;
  completedLessons: number;
  totalLessons: number;
  nextLesson: { id: string; title: string } | null;
}

/** Converts a lean populated enrollment into its public shape. */
export function toEnrollmentView(
  enrollment: LeanPopulatedEnrollment,
  progress: EnrollmentProgress,
): EnrollmentView {
  const view: EnrollmentView = {
    id: enrollment._id.toString(),
    student: {
      id: enrollment.student._id.toString(),
      name: enrollment.student.name,
      email: enrollment.student.email,
    },
    course: {
      id: enrollment.course._id.toString(),
      title: enrollment.course.title,
      slug: enrollment.course.slug,
      price: enrollment.course.price,
      isFree: enrollment.course.price === 0,
      status: enrollment.course.status,
    },
    status: enrollment.status,
    enrolledAt: enrollment.enrolledAt.toISOString(),
    progressPercentage: progress.progressPercentage,
    completedLessons: progress.completedLessons,
    totalLessons: progress.totalLessons,
    nextLesson: progress.nextLesson,
    createdAt: enrollment.createdAt.toISOString(),
    updatedAt: enrollment.updatedAt.toISOString(),
  };
  if (enrollment.course.thumbnailUrl !== undefined) {
    view.course.thumbnailUrl = enrollment.course.thumbnailUrl;
  }
  return view;
}
