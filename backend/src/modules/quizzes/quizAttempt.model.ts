import mongoose, { type HydratedDocument, Schema } from 'mongoose';
import type { QuestionType } from './question.model';

/**
 * Attempt lifecycle (brief §6E):
 * - in_progress: the student has started and not yet submitted. Only one
 *   in-progress attempt per (quiz, student) may exist (partial unique
 *   index below, plus the service check).
 * - submitted: answers sent in time; scored server-side.
 * - expired: the time limit ran out. A late submission is still scored
 *   from the answers it carried; an attempt that simply times out with
 *   no submission scores 0.
 * - abandoned: the student gave up voluntarily. Abandoned attempts do
 *   NOT count toward maxAttempts (only submitted + expired do).
 */
export const ATTEMPT_STATUSES = ['in_progress', 'submitted', 'expired', 'abandoned'] as const;

export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];

/**
 * A submitted answer value, stored in the order the options were
 * DISPLAYED to the student (the attempt snapshots the display order,
 * so a shuffled attempt stays interpretable after the fact):
 * - multiple choice: the displayed option index (number)
 * - multiple select: the displayed option indexes (number[])
 * - true/false: the chosen value (boolean)
 * - short answer: the answer text (string)
 */
export type AnswerValue = number | number[] | boolean | string;

/** One scored answer inside an attempt. */
export interface StoredAnswer {
  question: mongoose.Types.ObjectId;
  selectedAnswer: AnswerValue;
  isCorrect: boolean;
  pointsEarned: number;
}

/**
 * The option order a question was shown in: `order[displayIndex]` is
 * the original option index. Unshuffled questions carry the identity
 * order [0, 1, 2, ...].
 */
export interface OptionOrderEntry {
  question: mongoose.Types.ObjectId;
  order: number[];
}

export interface QuizAttemptAttributes {
  quiz: mongoose.Types.ObjectId;
  student: mongoose.Types.ObjectId;
  status: AttemptStatus;
  /** The order questions were presented (shuffled when the quiz shuffles). */
  questionOrder: mongoose.Types.ObjectId[];
  /** Per-question display order of options (identity when not shuffled). */
  optionOrders: OptionOrderEntry[];
  answers: StoredAnswer[];
  /** Points earned (server-side only — the client never computes a score). */
  score: number;
  /** Total points of the questions present when the attempt was scored. */
  totalPoints: number;
  /** Rounded percentage (score / totalPoints * 100; 0 when totalPoints is 0). */
  percentage: number;
  passed: boolean;
  startedAt: Date;
  submittedAt?: Date | undefined;
  timeSpentSeconds?: number | undefined;
}

export interface QuizAttemptDocument extends QuizAttemptAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type QuizAttemptModel = mongoose.Model<QuizAttemptDocument>;

/** One attempt in list responses (own attempts, instructor roster). */
export interface AttemptSummaryView {
  id: string;
  quizId: string;
  quizTitle: string;
  courseId: string;
  courseTitle?: string;
  student?: { id: string; name: string; email: string };
  status: AttemptStatus;
  score: number;
  totalPoints: number;
  percentage: number;
  passed: boolean;
  startedAt: string;
  submittedAt?: string;
  timeSpentSeconds?: number;
}

/** A question as presented to the student mid-attempt: no correct answers, no explanation. */
export interface AttemptQuestionView {
  id: string;
  type: QuestionType;
  questionText: string;
  options: { text: string }[];
  points: number;
  order: number;
}

/** The live attempt a student is taking. */
export interface AttemptInProgressView {
  id: string;
  quizId: string;
  quizTitle: string;
  courseId: string;
  status: 'in_progress';
  questions: AttemptQuestionView[];
  totalPoints: number;
  timeLimitMinutes: number | null;
  passingScorePercent: number;
  startedAt: string;
  /** The deadline for a timed quiz; absent when untimed. */
  expiresAt?: string;
}

/** One question in a submitted attempt's review. */
export interface AttemptReviewItem {
  questionId: string;
  questionText: string;
  type: QuestionType;
  /** Options in the order they were displayed to the student. */
  options: { text: string }[];
  /** The student's answer in display space; absent when unanswered. */
  selectedAnswer?: AnswerValue | undefined;
  /** The correct answer in display space (text for short answers). */
  correctAnswer: AnswerValue;
  acceptedKeywords?: string[];
  isCorrect: boolean;
  pointsEarned: number;
  points: number;
  explanation?: string;
}

/** A scored attempt with its full per-question review. */
export interface AttemptReviewView {
  id: string;
  quizId: string;
  quizTitle: string;
  courseId: string;
  status: Exclude<AttemptStatus, 'in_progress'>;
  score: number;
  totalPoints: number;
  percentage: number;
  passed: boolean;
  passingScorePercent: number;
  startedAt: string;
  submittedAt: string;
  timeSpentSeconds: number;
  review: AttemptReviewItem[];
}

const storedAnswerSchema = new Schema<StoredAnswer>(
  {
    question: { type: Schema.Types.ObjectId, ref: 'Question', required: true },
    selectedAnswer: { type: Schema.Types.Mixed, required: true },
    isCorrect: { type: Boolean, required: true, default: false },
    pointsEarned: { type: Number, required: true, min: 0, default: 0 },
  },
  { _id: false },
);

const optionOrderSchema = new Schema<OptionOrderEntry>(
  {
    question: { type: Schema.Types.ObjectId, ref: 'Question', required: true },
    order: { type: [Number], required: true },
  },
  { _id: false },
);

const quizAttemptSchema = new Schema<QuizAttemptDocument, QuizAttemptModel>(
  {
    quiz: { type: Schema.Types.ObjectId, ref: 'Quiz', required: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ATTEMPT_STATUSES, default: 'in_progress', required: true },
    questionOrder: {
      type: [Schema.Types.ObjectId],
      ref: 'Question',
      required: true,
      default: [],
    },
    optionOrders: { type: [optionOrderSchema], required: true, default: [] },
    answers: { type: [storedAnswerSchema], required: true, default: [] },
    score: { type: Number, required: true, min: 0, default: 0 },
    totalPoints: { type: Number, required: true, min: 0, default: 0 },
    percentage: { type: Number, required: true, min: 0, max: 100, default: 0 },
    passed: { type: Boolean, required: true, default: false },
    startedAt: { type: Date, required: true, default: () => new Date() },
    submittedAt: { type: Date, required: false },
    timeSpentSeconds: { type: Number, required: false, min: 0 },
  },
  { timestamps: true },
);

/**
 * One in-progress attempt per (quiz, student) — enforced at the
 * database level, so a race between two start requests cannot create
 * two live attempts. The service check turns the violation into a 409
 * with the existing attempt id.
 */
quizAttemptSchema.index(
  { quiz: 1, student: 1 },
  { unique: true, partialFilterExpression: { status: 'in_progress' } },
);
/** A quiz's attempts, newest first (instructor analytics + roster). */
quizAttemptSchema.index({ quiz: 1, startedAt: -1 });
/** A student's own attempts, newest first (the Quizzes page). */
quizAttemptSchema.index({ student: 1, startedAt: -1 });

export type QuizAttemptHydratedDocument = HydratedDocument<QuizAttemptDocument>;

export const QuizAttemptModel: QuizAttemptModel =
  (mongoose.models.QuizAttempt as QuizAttemptModel | undefined) ??
  mongoose.model<QuizAttemptDocument, QuizAttemptModel>('QuizAttempt', quizAttemptSchema);

/** Converts an attempt into its list shape. Titles are attached by the caller. */
export function toAttemptSummaryView(
  attempt: QuizAttemptDocument,
  quizTitle: string,
  courseId: string,
  courseTitle?: string,
  student?: { id: string; name: string; email: string },
): AttemptSummaryView {
  const view: AttemptSummaryView = {
    id: attempt.id as string,
    quizId: attempt.quiz.toString(),
    quizTitle,
    courseId,
    status: attempt.status,
    score: attempt.score,
    totalPoints: attempt.totalPoints,
    percentage: attempt.percentage,
    passed: attempt.passed,
    startedAt: attempt.startedAt.toISOString(),
  };
  if (courseTitle !== undefined) {
    view.courseTitle = courseTitle;
  }
  if (student !== undefined) {
    view.student = student;
  }
  if (attempt.submittedAt !== undefined) {
    view.submittedAt = attempt.submittedAt.toISOString();
  }
  if (attempt.timeSpentSeconds !== undefined) {
    view.timeSpentSeconds = attempt.timeSpentSeconds;
  }
  return view;
}
