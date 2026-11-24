import mongoose, { type HydratedDocument, Schema } from 'mongoose';

/** Question kinds (brief §6E). */
export const QUESTION_TYPES = [
  'multiple_choice',
  'multiple_select',
  'true_false',
  'short_answer',
] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

/** One answer option for a choice question. */
export interface QuestionOption {
  text: string;
}

export interface QuestionAttributes {
  quiz: mongoose.Types.ObjectId;
  type: QuestionType;
  questionText: string;
  /** Options for choice questions. True/false always carries ["True", "False"]; short answer carries none. */
  options: QuestionOption[];
  /** Multiple choice: the index of the correct option. */
  correctOptionIndex?: number | undefined;
  /** Multiple select: the indexes of the correct options (all must be picked, no partial credit). */
  correctOptionIndexes?: number[] | undefined;
  /** True/false: the correct value. */
  correctBoolean?: boolean | undefined;
  /**
   * Short answer: the accepted answer text. Scoring is an exact match
   * after normalizing (trim, lowercase, collapse whitespace) — see
   * scoring.ts. When `acceptedKeywords` is set, a keyword match also
   * passes; at least one of the two must be present for short answers.
   */
  correctAnswerText?: string | undefined;
  /** Short answer: keywords that must ALL appear in the answer (case-insensitive). */
  acceptedKeywords?: string[] | undefined;
  /** Points the question is worth (default 1). */
  points: number;
  /** Shown to the student only after submission, in review mode. */
  explanation?: string | undefined;
  /** Position inside the quiz (0-based, dense). */
  order: number;
}

export interface QuestionDocument extends QuestionAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type QuestionModel = mongoose.Model<QuestionDocument>;

/**
 * The public shape of a question. Correct answers and the explanation
 * are only included when `includeAnswers` is true (instructor view, or
 * a submitted attempt's review) — a student mid-attempt never sees them.
 */
export interface QuestionView {
  id: string;
  quizId: string;
  type: QuestionType;
  questionText: string;
  options: QuestionOption[];
  correctOptionIndex?: number;
  correctOptionIndexes?: number[];
  correctBoolean?: boolean;
  correctAnswerText?: string;
  acceptedKeywords?: string[];
  points: number;
  explanation?: string;
  order: number;
  createdAt: string;
  updatedAt: string;
}

const questionOptionSchema = new Schema<QuestionOption>(
  {
    text: { type: String, required: true, trim: true, minlength: 1, maxlength: 500 },
  },
  { _id: false },
);

const questionSchema = new Schema<QuestionDocument, QuestionModel>(
  {
    quiz: { type: Schema.Types.ObjectId, ref: 'Quiz', required: true },
    type: { type: String, enum: QUESTION_TYPES, required: true },
    questionText: { type: String, required: true, trim: true, minlength: 3, maxlength: 2000 },
    options: { type: [questionOptionSchema], required: true, default: [] },
    correctOptionIndex: { type: Number, required: false, min: 0 },
    correctOptionIndexes: { type: [Number], required: false, default: undefined },
    correctBoolean: { type: Boolean, required: false },
    correctAnswerText: { type: String, required: false, trim: true, maxlength: 500 },
    acceptedKeywords: { type: [String], required: false, default: undefined },
    points: { type: Number, required: true, min: 1, max: 100, default: 1 },
    explanation: { type: String, required: false, trim: true, maxlength: 1000 },
    order: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);

/** A quiz's questions, in order. The unique order forces two-phase reorders. */
questionSchema.index({ quiz: 1, order: 1 }, { unique: true });

export type QuestionHydratedDocument = HydratedDocument<QuestionDocument>;

export const QuestionModel: QuestionModel =
  (mongoose.models.Question as QuestionModel | undefined) ??
  mongoose.model<QuestionDocument, QuestionModel>('Question', questionSchema);

/**
 * Converts a question document into its public shape. Pass
 * `includeAnswers` only for the course owner / admin, or for a
 * submitted attempt's review — never for a live attempt.
 */
export function toQuestionView(
  question: QuestionDocument,
  includeAnswers: boolean,
): QuestionView {
  const view: QuestionView = {
    id: question.id as string,
    quizId: question.quiz.toString(),
    type: question.type,
    questionText: question.questionText,
    options: question.options.map((option) => ({ text: option.text })),
    points: question.points,
    order: question.order,
    createdAt: question.createdAt.toISOString(),
    updatedAt: question.updatedAt.toISOString(),
  };
  if (!includeAnswers) {
    return view;
  }
  if (question.correctOptionIndex !== undefined) {
    view.correctOptionIndex = question.correctOptionIndex;
  }
  if (question.correctOptionIndexes !== undefined) {
    view.correctOptionIndexes = [...question.correctOptionIndexes];
  }
  if (question.correctBoolean !== undefined) {
    view.correctBoolean = question.correctBoolean;
  }
  if (question.correctAnswerText !== undefined) {
    view.correctAnswerText = question.correctAnswerText;
  }
  if (question.acceptedKeywords !== undefined) {
    view.acceptedKeywords = [...question.acceptedKeywords];
  }
  if (question.explanation !== undefined) {
    view.explanation = question.explanation;
  }
  return view;
}

/** The two options every true/false question carries, in fixed order. */
export const TRUE_FALSE_OPTIONS: readonly QuestionOption[] = [
  { text: 'True' },
  { text: 'False' },
];
