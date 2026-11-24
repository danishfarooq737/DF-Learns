import { z } from 'zod';
import { isObjectId } from '../../utils/ids';
import { ATTEMPT_STATUSES } from './quizAttempt.model';
import { QUESTION_TYPES } from './question.model';

/**
 * Zod schemas for every quiz endpoint. Validation runs in middleware
 * before any business logic, so services only ever receive valid data.
 * `status` is deliberately absent from the update schema — publishing
 * goes through the publish/unpublish endpoints only (publish also
 * requires at least one question, enforced in the service).
 */

const questionOptionSchema = z.object({
  text: z.string().trim().min(1, 'Option text is required').max(500),
});

const quizFields = {
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(150),
  description: z.string().trim().max(1000).optional(),
  lessonId: z
    .string()
    .refine((value) => isObjectId(value), 'Lesson must be a valid id')
    .optional(),
  timeLimitMinutes: z.number().int().min(1).max(600).nullable().optional(),
  passingScorePercent: z.number().int().min(0).max(100).default(70),
  maxAttempts: z.number().int().min(1).max(100).nullable().optional(),
  shuffleQuestions: z.boolean().default(false),
  shuffleAnswers: z.boolean().default(false),
};

export const createQuizSchema = z.object(quizFields).strict();

export const updateQuizSchema = z
  .object({
    title: quizFields.title.optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    lessonId: z
      .string()
      .refine((value) => isObjectId(value), 'Lesson must be a valid id')
      .nullable()
      .optional(),
    timeLimitMinutes: quizFields.timeLimitMinutes,
    passingScorePercent: z.number().int().min(0).max(100).optional(),
    maxAttempts: quizFields.maxAttempts,
    shuffleQuestions: z.boolean().optional(),
    shuffleAnswers: z.boolean().optional(),
  })
  .strict()
  .refine((values) => Object.keys(values).length > 0, 'Provide at least one field to update');

const questionBaseFields = {
  questionText: z
    .string()
    .trim()
    .min(3, 'Question text must be at least 3 characters')
    .max(2000),
  points: z.number().int().min(1).max(100).default(1),
  explanation: z.string().trim().max(1000).optional(),
};

/**
 * Per-type question validation. The discriminated union gives
 * field-level errors per question kind; the service re-validates merged
 * values on update (defense in depth), so a type change cannot leave a
 * question with correct answers that no longer match its type.
 */
export const createQuestionSchema = z
  .discriminatedUnion('type', [
    z
      .object({
        ...questionBaseFields,
        type: z.literal('multiple_choice'),
        options: z.array(questionOptionSchema).min(2).max(6),
        correctOptionIndex: z.number().int().min(0),
      })
      .strict(),
    z
      .object({
        ...questionBaseFields,
        type: z.literal('multiple_select'),
        options: z.array(questionOptionSchema).min(2).max(8),
        correctOptionIndexes: z
          .array(z.number().int().min(0))
          .min(1, 'Pick at least one correct option')
          .max(8),
      })
      .strict(),
    z
      .object({
        ...questionBaseFields,
        type: z.literal('true_false'),
        correctBoolean: z.boolean(),
        /** Accepted and ignored: true/false always carries True/False (forced in the service). */
        options: z.array(questionOptionSchema).max(8).optional(),
      })
      .strict(),
    z
      .object({
        ...questionBaseFields,
        type: z.literal('short_answer'),
        correctAnswerText: z.string().trim().min(1).max(500).optional(),
        acceptedKeywords: z
          .array(z.string().trim().min(1).max(100))
          .max(20)
          .optional(),
      })
      .strict(),
  ])
  .superRefine((values, context) => {
    if (values.type === 'multiple_choice') {
      if (values.correctOptionIndex >= values.options.length) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['correctOptionIndex'],
          message: 'Correct option index is out of range',
        });
      }
      return;
    }
    if (values.type === 'multiple_select') {
      const uniqueIndexes = new Set(values.correctOptionIndexes);
      if (uniqueIndexes.size !== values.correctOptionIndexes.length) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['correctOptionIndexes'],
          message: 'Correct option indexes must be unique',
        });
      }
      if (values.correctOptionIndexes.some((index) => index >= values.options.length)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['correctOptionIndexes'],
          message: 'A correct option index is out of range',
        });
      }
      return;
    }
    if (values.type === 'short_answer') {
      const hasAnswer =
        values.correctAnswerText !== undefined && values.correctAnswerText !== '';
      const hasKeywords =
        values.acceptedKeywords !== undefined && values.acceptedKeywords.length > 0;
      if (!hasAnswer && !hasKeywords) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['correctAnswerText'],
          message: 'Provide an accepted answer or at least one keyword',
        });
      }
    }
  });

export const updateQuestionSchema = z
  .object({
    type: z.enum(QUESTION_TYPES).optional(),
    questionText: questionBaseFields.questionText.optional(),
    options: z.array(questionOptionSchema).min(2).max(8).optional(),
    correctOptionIndex: z.number().int().min(0).nullable().optional(),
    correctOptionIndexes: z.array(z.number().int().min(0)).max(8).nullable().optional(),
    correctBoolean: z.boolean().nullable().optional(),
    correctAnswerText: z.string().trim().min(1).max(500).nullable().optional(),
    acceptedKeywords: z
      .array(z.string().trim().min(1).max(100))
      .max(20)
      .nullable()
      .optional(),
    points: z.number().int().min(1).max(100).optional(),
    explanation: z.string().trim().max(1000).nullable().optional(),
  })
  .strict()
  .refine((values) => Object.keys(values).length > 0, 'Provide at least one field to update');

export const reorderQuestionsSchema = z
  .object({
    questionIds: z
      .array(z.string().refine((value) => isObjectId(value), 'Question must be a valid id'))
      .min(1, 'Provide at least one question id'),
  })
  .strict();

/** One submitted answer: the question id plus the value in display space. */
export const submitAttemptSchema = z
  .object({
    answers: z
      .array(
        z.object({
          questionId: z
            .string()
            .refine((value) => isObjectId(value), 'Question must be a valid id'),
          selectedAnswer: z.union([
            z.number().int(),
            z.array(z.number().int()),
            z.boolean(),
            z.string().max(5000),
          ]),
        }),
      )
      .max(200),
  })
  .strict()
  .superRefine((values, context) => {
    const seenQuestionIds = new Set<string>();
    for (const answer of values.answers) {
      if (seenQuestionIds.has(answer.questionId)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['answers'],
          message: 'Each question may be answered only once',
        });
        return;
      }
      seenQuestionIds.add(answer.questionId);
    }
  });

export const attemptListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const myAttemptListQuerySchema = z.object({
  status: z.enum(ATTEMPT_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export type CreateQuizInput = z.infer<typeof createQuizSchema>;
export type UpdateQuizInput = z.infer<typeof updateQuizSchema>;
export type CreateQuestionInput = z.infer<typeof createQuestionSchema>;
export type UpdateQuestionInput = z.infer<typeof updateQuestionSchema>;
export type ReorderQuestionsInput = z.infer<typeof reorderQuestionsSchema>;
export type SubmitAttemptInput = z.infer<typeof submitAttemptSchema>;
export type AttemptListQuery = z.infer<typeof attemptListQuerySchema>;
export type MyAttemptListQuery = z.infer<typeof myAttemptListQuerySchema>;
