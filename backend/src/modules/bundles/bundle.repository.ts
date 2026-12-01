import mongoose from 'mongoose';
import {
  BundleEnrollmentModel,
  BundleModel,
  type BundleDocument,
  type BundleEnrollmentDocument,
  type LeanPopulatedBundle,
} from './bundle.model';

export async function createBundle(attributes: {
  name: string;
  description: string;
  courses: mongoose.Types.ObjectId[];
  price: number;
  createdBy: mongoose.Types.ObjectId;
}): Promise<BundleDocument> {
  const bundle = new BundleModel(attributes);
  await bundle.save();
  return bundle;
}

export async function findBundleById(bundleId: string): Promise<BundleDocument | null> {
  return BundleModel.findById(bundleId).exec();
}

/** Lean bundle with its courses populated (title/slug/price/status only). */
export async function findLeanBundleById(
  bundleId: string,
): Promise<LeanPopulatedBundle | null> {
  const bundle = await BundleModel.findById(bundleId)
    .populate('courses', 'title slug price status')
    .lean()
    .exec();
  return bundle as unknown as LeanPopulatedBundle | null;
}

/** All bundles, newest first, with courses populated. */
export async function listLeanBundles(
  skip: number,
  limit: number,
): Promise<LeanPopulatedBundle[]> {
  const bundles = await BundleModel.find({})
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .populate('courses', 'title slug price status')
    .lean()
    .exec();
  return bundles as unknown as LeanPopulatedBundle[];
}

export async function countBundles(): Promise<number> {
  return BundleModel.countDocuments({}).exec();
}

/** Persists changes made to a loaded bundle document. */
export async function saveBundle(bundle: BundleDocument): Promise<BundleDocument> {
  await bundle.save();
  return bundle;
}

export async function deleteBundleById(bundleId: string): Promise<void> {
  await BundleModel.deleteOne({ _id: new mongoose.Types.ObjectId(bundleId) }).exec();
}

/** How many students enrolled in one bundle. */
export async function countBundleEnrollments(bundleId: string): Promise<number> {
  return BundleEnrollmentModel.countDocuments({
    bundle: new mongoose.Types.ObjectId(bundleId),
  }).exec();
}

/** Bundle enrollment counts for many bundles at once. */
export async function countBundleEnrollmentsForMany(
  bundleIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const bundleId of bundleIds) {
    counts.set(bundleId, 0);
  }
  if (bundleIds.length === 0) {
    return counts;
  }
  const rows = await BundleEnrollmentModel.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
    {
      $match: {
        bundle: { $in: bundleIds.map((bundleId) => new mongoose.Types.ObjectId(bundleId)) },
      },
    },
    { $group: { _id: '$bundle', count: { $sum: 1 } } },
  ]).exec();
  for (const row of rows) {
    counts.set(row._id.toString(), row.count);
  }
  return counts;
}

export async function findBundleEnrollment(
  studentId: string,
  bundleId: string,
): Promise<BundleEnrollmentDocument | null> {
  return BundleEnrollmentModel.findOne({
    student: new mongoose.Types.ObjectId(studentId),
    bundle: new mongoose.Types.ObjectId(bundleId),
  }).exec();
}

export async function createBundleEnrollment(attributes: {
  student: mongoose.Types.ObjectId;
  bundle: mongoose.Types.ObjectId;
}): Promise<BundleEnrollmentDocument> {
  const enrollment = new BundleEnrollmentModel(attributes);
  await enrollment.save();
  return enrollment;
}

/** The bundles one student enrolled in, newest first, courses populated. */
export async function listLeanBundlesForStudent(
  studentId: string,
  skip: number,
  limit: number,
): Promise<LeanPopulatedBundle[]> {
  const enrollments = await BundleEnrollmentModel.find({
    student: new mongoose.Types.ObjectId(studentId),
  })
    .sort({ enrolledAt: -1 })
    .skip(skip)
    .limit(limit)
    .populate({
      path: 'bundle',
      populate: { path: 'courses', select: 'title slug price status' },
    })
    .lean()
    .exec();
  const bundles: LeanPopulatedBundle[] = [];
  for (const enrollment of enrollments) {
    const bundle = enrollment.bundle as unknown as LeanPopulatedBundle | null;
    if (bundle !== null) {
      bundles.push(bundle);
    }
  }
  return bundles;
}

export async function countBundlesForStudent(studentId: string): Promise<number> {
  return BundleEnrollmentModel.countDocuments({
    student: new mongoose.Types.ObjectId(studentId),
  }).exec();
}
