import mongoose from 'mongoose';
import {
  LessonSummaryModel,
  type LessonSummaryDocument,
  type LessonSummarySource,
} from './lessonSummary.model';

export async function findSummaryByLesson(
  lessonId: string,
): Promise<LessonSummaryDocument | null> {
  return LessonSummaryModel.findOne({ lesson: new mongoose.Types.ObjectId(lessonId) }).exec();
}

/** Creates or replaces the cached summary for one lesson (one summary per lesson). */
export async function upsertSummaryForLesson(attributes: {
  lesson: mongoose.Types.ObjectId;
  course: mongoose.Types.ObjectId;
  summary: string;
  source: LessonSummarySource;
  provider: string;
  providerModel: string;
  generatedAt: Date;
}): Promise<LessonSummaryDocument> {
  const summary = await LessonSummaryModel.findOneAndUpdate(
    { lesson: attributes.lesson },
    { $set: attributes },
    { new: true, upsert: true },
  ).exec();
  if (summary === null) {
    throw new Error('Failed to store the lesson summary');
  }
  return summary;
}
