import mongoose from 'mongoose';
import { sessionOptions } from '../../utils/transaction';
import { LessonModel, type LessonDocument, type LessonType } from './lesson.model';

export async function findLessonById(lessonId: string): Promise<LessonDocument | null> {
  return LessonModel.findById(lessonId).exec();
}

export async function listLessonsForSection(
  sectionId: string,
): Promise<LessonDocument[]> {
  return LessonModel.find({ section: sectionId }).sort({ order: 1 }).exec();
}

export async function listLessonsForCourse(courseId: string): Promise<LessonDocument[]> {
  return LessonModel.find({ course: courseId }).sort({ order: 1 }).exec();
}

export async function findMaxLessonOrder(sectionId: string): Promise<number> {
  const lastLesson = await LessonModel.findOne({ section: sectionId })
    .sort({ order: -1 })
    .select('order')
    .exec();
  return lastLesson === null ? -1 : lastLesson.order;
}

export async function createLesson(attributes: {
  course: mongoose.Types.ObjectId;
  section: mongoose.Types.ObjectId;
  title: string;
  description?: string | undefined;
  type: LessonType;
  content: string;
  durationSeconds: number;
  order: number;
}): Promise<LessonDocument> {
  const lesson = new LessonModel(attributes);
  await lesson.save();
  return lesson;
}

/** Persists changes made to a loaded lesson document. */
export async function saveLesson(lesson: LessonDocument): Promise<LessonDocument> {
  await lesson.save();
  return lesson;
}

export async function deleteLessonById(
  lessonId: string,
  session?: mongoose.ClientSession,
): Promise<void> {
  await LessonModel.deleteOne({ _id: lessonId }, sessionOptions(session)).exec();
}

export async function deleteLessonsForCourse(
  courseId: string,
  session?: mongoose.ClientSession,
): Promise<void> {
  await LessonModel.deleteMany({ course: courseId }, sessionOptions(session)).exec();
}

export async function deleteLessonsForSection(
  sectionId: string,
  session?: mongoose.ClientSession,
): Promise<void> {
  await LessonModel.deleteMany({ section: sectionId }, sessionOptions(session)).exec();
}

/** Applies a new order (0-based) to the given lessons in one write. */
export async function setLessonOrders(
  orderedLessonIds: string[],
  session?: mongoose.ClientSession,
): Promise<void> {
  // Two phases for the same reason as setSectionOrders: the unique
  // {section, order} index would collide while a swap is half-applied.
  const temporaryOffset = 1_000_000;
  const options = sessionOptions(session);
  const temporaryOperations = orderedLessonIds.map((lessonId, index) => ({
    updateOne: {
      filter: { _id: new mongoose.Types.ObjectId(lessonId) },
      update: { $set: { order: index + temporaryOffset } },
    },
  }));
  await LessonModel.bulkWrite(temporaryOperations, options);
  const finalOperations = orderedLessonIds.map((lessonId, index) => ({
    updateOne: {
      filter: { _id: new mongoose.Types.ObjectId(lessonId) },
      update: { $set: { order: index } },
    },
  }));
  await LessonModel.bulkWrite(finalOperations, options);
}
