import mongoose from 'mongoose';
import {
  EnrollmentModel,
  type EnrollmentDocument,
  type EnrollmentStatus,
  type LeanPopulatedEnrollment,
} from './enrollment.model';

export async function findEnrollmentByStudentAndCourse(
  studentId: string,
  courseId: string,
): Promise<EnrollmentDocument | null> {
  return EnrollmentModel.findOne({
    student: new mongoose.Types.ObjectId(studentId),
    course: new mongoose.Types.ObjectId(courseId),
  }).exec();
}

export async function findEnrollmentById(
  enrollmentId: string,
): Promise<EnrollmentDocument | null> {
  return EnrollmentModel.findById(enrollmentId).exec();
}

/** Lean enrollment with student + course populated (for view building). */
export async function findLeanEnrollmentById(
  enrollmentId: string,
): Promise<LeanPopulatedEnrollment | null> {
  const enrollment = await EnrollmentModel.findById(enrollmentId)
    .populate('student', 'name email')
    .populate('course', 'title slug thumbnailUrl price status')
    .lean()
    .exec();
  return enrollment as unknown as LeanPopulatedEnrollment | null;
}

export async function createEnrollment(attributes: {
  student: mongoose.Types.ObjectId;
  course: mongoose.Types.ObjectId;
  status: EnrollmentStatus;
}): Promise<EnrollmentDocument> {
  const enrollment = new EnrollmentModel(attributes);
  await enrollment.save();
  return enrollment;
}

/** Persists changes made to a loaded enrollment document. */
export async function saveEnrollment(
  enrollment: EnrollmentDocument,
): Promise<EnrollmentDocument> {
  await enrollment.save();
  return enrollment;
}

/** A student's own enrollments, newest first, with the course populated. */
export async function listEnrollmentsForStudent(
  studentId: string,
  skip: number,
  limit: number,
  status?: EnrollmentStatus,
): Promise<LeanPopulatedEnrollment[]> {
  const filter: Record<string, unknown> = {
    student: new mongoose.Types.ObjectId(studentId),
  };
  if (status !== undefined) {
    filter.status = status;
  }
  const enrollments = await EnrollmentModel.find(filter)
    .sort({ enrolledAt: -1 })
    .skip(skip)
    .limit(limit)
    .populate('student', 'name email')
    .populate('course', 'title slug thumbnailUrl price status')
    .lean()
    .exec();
  return enrollments as unknown as LeanPopulatedEnrollment[];
}

export async function countEnrollmentsForStudent(
  studentId: string,
  status?: EnrollmentStatus,
): Promise<number> {
  const filter: Record<string, unknown> = {
    student: new mongoose.Types.ObjectId(studentId),
  };
  if (status !== undefined) {
    filter.status = status;
  }
  return EnrollmentModel.countDocuments(filter).exec();
}

/** A course's roster, oldest first, with the student populated. */
export async function listEnrollmentsForCourse(
  courseId: string,
  skip: number,
  limit: number,
  status?: EnrollmentStatus,
): Promise<LeanPopulatedEnrollment[]> {
  const filter: Record<string, unknown> = {
    course: new mongoose.Types.ObjectId(courseId),
  };
  if (status !== undefined) {
    filter.status = status;
  }
  const enrollments = await EnrollmentModel.find(filter)
    .sort({ enrolledAt: 1 })
    .skip(skip)
    .limit(limit)
    .populate('student', 'name email')
    .populate('course', 'title slug thumbnailUrl price status')
    .lean()
    .exec();
  return enrollments as unknown as LeanPopulatedEnrollment[];
}

export async function countEnrollmentsForCourse(
  courseId: string,
  status?: EnrollmentStatus,
): Promise<number> {
  const filter: Record<string, unknown> = {
    course: new mongoose.Types.ObjectId(courseId),
  };
  if (status !== undefined) {
    filter.status = status;
  }
  return EnrollmentModel.countDocuments(filter).exec();
}
