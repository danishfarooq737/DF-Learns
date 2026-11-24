import mongoose from 'mongoose';
import { sessionOptions } from '../../utils/transaction';
import {
  QuizAttemptModel,
  type AttemptStatus,
  type QuizAttemptDocument,
  type OptionOrderEntry,
} from './quizAttempt.model';

/** Attempts that count toward maxAttempts: submitted + expired (never abandoned). */
const COUNTED_ATTEMPT_STATUSES: readonly AttemptStatus[] = ['submitted', 'expired'];

export async function findAttemptById(
  attemptId: string,
): Promise<QuizAttemptDocument | null> {
  return QuizAttemptModel.findById(attemptId).exec();
}

/** The student's live attempt for a quiz, if one exists. */
export async function findInProgressAttempt(
  quizId: string,
  studentId: string,
): Promise<QuizAttemptDocument | null> {
  return QuizAttemptModel.findOne({
    quiz: quizId,
    student: studentId,
    status: 'in_progress',
  }).exec();
}

/** How many counted attempts (submitted + expired) a student has used on a quiz. */
export async function countCountedAttempts(
  quizId: string,
  studentId: string,
): Promise<number> {
  return QuizAttemptModel.countDocuments({
    quiz: quizId,
    student: studentId,
    status: { $in: COUNTED_ATTEMPT_STATUSES },
  }).exec();
}

export async function listAttemptsForQuiz(
  quizId: string,
  skip: number,
  limit: number,
): Promise<QuizAttemptDocument[]> {
  return QuizAttemptModel.find({ quiz: quizId })
    .sort({ startedAt: -1 })
    .skip(skip)
    .limit(limit)
    .exec();
}

export async function countAttemptsForQuiz(quizId: string): Promise<number> {
  return QuizAttemptModel.countDocuments({ quiz: quizId }).exec();
}

/** Every submitted/expired attempt of a quiz (instructor analytics input). */
export async function listScoredAttemptsForQuiz(
  quizId: string,
): Promise<QuizAttemptDocument[]> {
  return QuizAttemptModel.find({
    quiz: quizId,
    status: { $in: COUNTED_ATTEMPT_STATUSES },
  }).exec();
}

/** A student's own attempts for one quiz, newest first. */
export async function listAttemptsForStudentAndQuiz(
  quizId: string,
  studentId: string,
  skip: number,
  limit: number,
): Promise<QuizAttemptDocument[]> {
  return QuizAttemptModel.find({ quiz: quizId, student: studentId })
    .sort({ startedAt: -1 })
    .skip(skip)
    .limit(limit)
    .exec();
}

export async function countAttemptsForStudentAndQuiz(
  quizId: string,
  studentId: string,
): Promise<number> {
  return QuizAttemptModel.countDocuments({ quiz: quizId, student: studentId }).exec();
}

/** A student's attempts across all quizzes, newest first (the Quizzes page). */
export async function listAttemptsForStudent(
  studentId: string,
  skip: number,
  limit: number,
  status?: AttemptStatus,
): Promise<QuizAttemptDocument[]> {
  const filter: Record<string, unknown> = { student: studentId };
  if (status !== undefined) {
    filter.status = status;
  }
  return QuizAttemptModel.find(filter)
    .sort({ startedAt: -1 })
    .skip(skip)
    .limit(limit)
    .exec();
}

export async function countAttemptsForStudent(
  studentId: string,
  status?: AttemptStatus,
): Promise<number> {
  const filter: Record<string, unknown> = { student: studentId };
  if (status !== undefined) {
    filter.status = status;
  }
  return QuizAttemptModel.countDocuments(filter).exec();
}

export async function createAttempt(attributes: {
  quiz: mongoose.Types.ObjectId;
  student: mongoose.Types.ObjectId;
  questionOrder: mongoose.Types.ObjectId[];
  optionOrders: OptionOrderEntry[];
}): Promise<QuizAttemptDocument> {
  const attempt = new QuizAttemptModel({
    ...attributes,
    status: 'in_progress',
    answers: [],
    score: 0,
    totalPoints: 0,
    percentage: 0,
    passed: false,
  });
  await attempt.save();
  return attempt;
}

/** Persists changes made to a loaded attempt document. */
export async function saveAttempt(attempt: QuizAttemptDocument): Promise<QuizAttemptDocument> {
  await attempt.save();
  return attempt;
}

export async function deleteAttemptsForQuiz(
  quizId: string,
  session?: mongoose.ClientSession,
): Promise<void> {
  await QuizAttemptModel.deleteMany({ quiz: quizId }, sessionOptions(session)).exec();
}

/** True when the error is a MongoDB duplicate-key violation (code 11000). */
export function isDuplicateKeyError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate = error as { code?: unknown };
  return candidate.code === 11000;
}
