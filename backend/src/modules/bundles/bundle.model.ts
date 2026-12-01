import mongoose, { type HydratedDocument, Schema } from 'mongoose';

/**
 * A course bundle: an admin groups several courses under one name and
 * (optionally) one price. Enrolling in a bundle creates a real
 * per-course enrollment for every course in it (see bundle.service),
 * so the existing access checks keep working unchanged. A bundle
 * enrollment record tracks which students took the bundle itself.
 */
export interface BundleAttributes {
  name: string;
  description: string;
  courses: mongoose.Types.ObjectId[];
  /** Bundle price, 0 = free. Defaults to the sum of the courses only in the UI — stored as given. */
  price: number;
  createdBy: mongoose.Types.ObjectId;
}

export interface BundleDocument extends BundleAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type BundleModel = mongoose.Model<BundleDocument>;

/** One course inside a bundle, as returned to clients. */
export interface BundleCourseView {
  id: string;
  title: string;
  slug: string;
  price: number;
  status: string;
}

/** The public shape of a bundle, with its courses populated. */
export interface BundleView {
  id: string;
  name: string;
  description: string;
  courses: BundleCourseView[];
  price: number;
  enrollmentCount: number;
  createdAt: string;
  updatedAt: string;
}

const bundleSchema = new Schema<BundleDocument, BundleModel>(
  {
    name: { type: String, required: true, trim: true, minlength: 3, maxlength: 150 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 5000 },
    courses: {
      type: [Schema.Types.ObjectId],
      ref: 'Course',
      required: true,
      validate: {
        validator: (courseIds: mongoose.Types.ObjectId[]): boolean => courseIds.length >= 2,
        message: 'A bundle must contain at least two courses',
      },
    },
    price: { type: Number, required: true, min: 0, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

bundleSchema.index({ createdAt: -1 });

export type BundleHydratedDocument = HydratedDocument<BundleDocument>;

export const BundleModel: BundleModel =
  (mongoose.models.Bundle as BundleModel | undefined) ??
  mongoose.model<BundleDocument, BundleModel>('Bundle', bundleSchema);

/** A lean bundle with its courses populated (for view building). */
export interface LeanPopulatedBundle {
  _id: mongoose.Types.ObjectId;
  name: string;
  description: string;
  courses: Array<{
    _id: mongoose.Types.ObjectId;
    title: string;
    slug: string;
    price: number;
    status: string;
  }>;
  price: number;
  createdAt: Date;
  updatedAt: Date;
}

/** Converts a lean populated bundle into its public shape. */
export function toBundleView(bundle: LeanPopulatedBundle, enrollmentCount: number): BundleView {
  return {
    id: bundle._id.toString(),
    name: bundle.name,
    description: bundle.description,
    courses: bundle.courses.map((course) => ({
      id: course._id.toString(),
      title: course.title,
      slug: course.slug,
      price: course.price,
      status: course.status,
    })),
    price: bundle.price,
    enrollmentCount,
    createdAt: bundle.createdAt.toISOString(),
    updatedAt: bundle.updatedAt.toISOString(),
  };
}

/** One student's enrollment in a bundle (the bundle-level record). */
export interface BundleEnrollmentAttributes {
  student: mongoose.Types.ObjectId;
  bundle: mongoose.Types.ObjectId;
  enrolledAt: Date;
}

export interface BundleEnrollmentDocument
  extends BundleEnrollmentAttributes,
    mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type BundleEnrollmentModel = mongoose.Model<BundleEnrollmentDocument>;

const bundleEnrollmentSchema = new Schema<BundleEnrollmentDocument, BundleEnrollmentModel>(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    bundle: { type: Schema.Types.ObjectId, ref: 'Bundle', required: true },
    enrolledAt: { type: Date, required: true, default: () => new Date() },
  },
  { timestamps: true },
);

/** One bundle enrollment per student per bundle. */
bundleEnrollmentSchema.index({ student: 1, bundle: 1 }, { unique: true });
bundleEnrollmentSchema.index({ bundle: 1, enrolledAt: -1 });
bundleEnrollmentSchema.index({ student: 1, enrolledAt: -1 });

export type BundleEnrollmentHydratedDocument = HydratedDocument<BundleEnrollmentDocument>;

export const BundleEnrollmentModel: BundleEnrollmentModel =
  (mongoose.models.BundleEnrollment as BundleEnrollmentModel | undefined) ??
  mongoose.model<BundleEnrollmentDocument, BundleEnrollmentModel>(
    'BundleEnrollment',
    bundleEnrollmentSchema,
  );
