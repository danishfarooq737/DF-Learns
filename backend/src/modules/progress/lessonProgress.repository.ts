import mongoose from 'mongoose';
import {
  LessonProgressModel,
  type LessonProgressDocument,
  type LessonProgressStatus,
} from './lessonProgress.model';

export async function findProgressByEnrollmentAndLesson(
  enrollmentId: string,
  lessonId: string,
): Promise<LessonProgressDocument | null> {
  return LessonProgressModel.findOne({
    enrollment: new mongoose.Types.ObjectId(enrollmentId),
    lesson: new mongoose.Types.ObjectId(lessonId),
  }).exec();
}

/** All progress rows of one enrollment (the course-progress read). */
export async function listProgressForEnrollment(
  enrollmentId: string,
): Promise<LessonProgressDocument[]> {
  return LessonProgressModel.find({
    enrollment: new mongoose.Types.ObjectId(enrollmentId),
  }).exec();
}

/** Creates the progress row for an enrollment+lesson pair (status not_started). */
export async function createProgress(attributes: {
  enrollment: mongoose.Types.ObjectId;
  lesson: mongoose.Types.ObjectId;
  status: LessonProgressStatus;
  lastPositionSeconds: number;
}): Promise<LessonProgressDocument> {
  const progress = new LessonProgressModel(attributes);
  await progress.save();
  return progress;
}

/** Persists changes made to a loaded progress document. */
export async function saveProgress(
  progress: LessonProgressDocument,
): Promise<LessonProgressDocument> {
  await progress.save();
  return progress;
}

/** How many lessons of the enrollment are completed. */
export async function countCompletedForEnrollment(enrollmentId: string): Promise<number> {
  return LessonProgressModel.countDocuments({
    enrollment: new mongoose.Types.ObjectId(enrollmentId),
    status: 'completed',
  }).exec();
}

/** Removes progress rows for one lesson (lesson deletion cleanup). */
export async function deleteProgressForLesson(
  lessonId: string,
  session?: mongoose.ClientSession,
): Promise<void> {
  const options =
    session === undefined ? {} : { session };
  await LessonProgressModel.deleteMany(
    { lesson: new mongoose.Types.ObjectId(lessonId) },
    options,
  ).exec();
}

/** Removes progress rows for several lessons (section deletion cleanup). */
export async function deleteProgressForLessons(
  lessonIds: string[],
  session?: mongoose.ClientSession,
): Promise<void> {
  if (lessonIds.length === 0) {
    return;
  }
  const options =
    session === undefined ? {} : { session };
  await LessonProgressModel.deleteMany(
    { lesson: { $in: lessonIds.map((lessonId) => new mongoose.Types.ObjectId(lessonId)) } },
    options,
  ).exec();
}
