import mongoose from 'mongoose';
import { sessionOptions } from '../../utils/transaction';
import {
  QuestionModel,
  type QuestionDocument,
  type QuestionType,
} from './question.model';

export async function findQuestionById(questionId: string): Promise<QuestionDocument | null> {
  return QuestionModel.findById(questionId).exec();
}

/** A quiz's questions, in order. */
export async function listQuestionsForQuiz(quizId: string): Promise<QuestionDocument[]> {
  return QuestionModel.find({ quiz: quizId }).sort({ order: 1 }).exec();
}

export async function findMaxQuestionOrder(quizId: string): Promise<number> {
  const lastQuestion = await QuestionModel.findOne({ quiz: quizId })
    .sort({ order: -1 })
    .select('order')
    .exec();
  return lastQuestion === null ? -1 : lastQuestion.order;
}

export async function countQuestionsForQuiz(quizId: string): Promise<number> {
  return QuestionModel.countDocuments({ quiz: quizId }).exec();
}

export async function createQuestion(attributes: {
  quiz: mongoose.Types.ObjectId;
  type: QuestionType;
  questionText: string;
  options: { text: string }[];
  correctOptionIndex?: number | undefined;
  correctOptionIndexes?: number[] | undefined;
  correctBoolean?: boolean | undefined;
  correctAnswerText?: string | undefined;
  acceptedKeywords?: string[] | undefined;
  points: number;
  explanation?: string | undefined;
  order: number;
}): Promise<QuestionDocument> {
  const question = new QuestionModel(attributes);
  await question.save();
  return question;
}

/** Persists changes made to a loaded question document. */
export async function saveQuestion(question: QuestionDocument): Promise<QuestionDocument> {
  await question.save();
  return question;
}

export async function deleteQuestionById(
  questionId: string,
  session?: mongoose.ClientSession,
): Promise<void> {
  await QuestionModel.deleteOne({ _id: questionId }, sessionOptions(session)).exec();
}

export async function deleteQuestionsForQuiz(
  quizId: string,
  session?: mongoose.ClientSession,
): Promise<void> {
  await QuestionModel.deleteMany({ quiz: quizId }, sessionOptions(session)).exec();
}

/**
 * Applies a new order (0-based) to the given questions in one write.
 * Two phases for the same reason as setLessonOrders: the unique
 * {quiz, order} index would collide while a swap is half-applied.
 */
export async function setQuestionOrders(
  orderedQuestionIds: string[],
  session?: mongoose.ClientSession,
): Promise<void> {
  const temporaryOffset = 1_000_000;
  const options = sessionOptions(session);
  const temporaryOperations = orderedQuestionIds.map((questionId, index) => ({
    updateOne: {
      filter: { _id: new mongoose.Types.ObjectId(questionId) },
      update: { $set: { order: index + temporaryOffset } },
    },
  }));
  await QuestionModel.bulkWrite(temporaryOperations, options);
  const finalOperations = orderedQuestionIds.map((questionId, index) => ({
    updateOne: {
      filter: { _id: new mongoose.Types.ObjectId(questionId) },
      update: { $set: { order: index } },
    },
  }));
  await QuestionModel.bulkWrite(finalOperations, options);
}
