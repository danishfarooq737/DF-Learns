import mongoose from 'mongoose';
import { sessionOptions } from '../../utils/transaction';
import { QuizModel, type QuizDocument, type QuizStatus } from './quiz.model';

export async function findQuizById(quizId: string): Promise<QuizDocument | null> {
  return QuizModel.findById(quizId).exec();
}

/** A course's quizzes, newest first (the instructor's builder list). */
export async function listQuizzesForCourse(courseId: string): Promise<QuizDocument[]> {
  return QuizModel.find({ course: courseId }).sort({ createdAt: -1 }).exec();
}

/** The published quizzes of a course (what an enrolled student may attempt). */
export async function listPublishedQuizzesForCourse(
  courseId: string,
): Promise<QuizDocument[]> {
  return QuizModel.find({ course: courseId, status: 'published' })
    .sort({ createdAt: -1 })
    .exec();
}

export async function createQuiz(attributes: {
  course: mongoose.Types.ObjectId;
  lesson?: mongoose.Types.ObjectId | null | undefined;
  title: string;
  description?: string | undefined;
  timeLimitMinutes?: number | null | undefined;
  passingScorePercent: number;
  maxAttempts?: number | null | undefined;
  shuffleQuestions: boolean;
  shuffleAnswers: boolean;
  aiGenerated?: boolean | undefined;
  aiGeneratedAt?: Date | null | undefined;
}): Promise<QuizDocument> {
  const quiz = new QuizModel({ ...attributes, status: 'draft' });
  await quiz.save();
  return quiz;
}

/** Persists changes made to a loaded quiz document. */
export async function saveQuiz(quiz: QuizDocument): Promise<QuizDocument> {
  await quiz.save();
  return quiz;
}

export async function deleteQuizById(
  quizId: string,
  session?: mongoose.ClientSession,
): Promise<void> {
  await QuizModel.deleteOne({ _id: quizId }, sessionOptions(session)).exec();
}

/** Deletes every quiz of a course (course delete cascade, inside its transaction). */
export async function deleteQuizzesForCourse(
  courseId: string,
  session?: mongoose.ClientSession,
): Promise<void> {
  await QuizModel.deleteMany({ course: courseId }, sessionOptions(session)).exec();
}

/** Counts quizzes of a course in one status (used by the course delete guard). */
export async function countQuizzesForCourse(
  courseId: string,
  status?: QuizStatus,
): Promise<number> {
  const filter: Record<string, unknown> = { course: new mongoose.Types.ObjectId(courseId) };
  if (status !== undefined) {
    filter.status = status;
  }
  return QuizModel.countDocuments(filter).exec();
}
