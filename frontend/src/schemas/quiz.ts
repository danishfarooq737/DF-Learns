import { z } from 'zod';

/**
 * Client-side form validation schemas for quizzes. These mirror the
 * backend Zod validators so users get instant feedback; the backend
 * still validates everything again and is the final authority.
 */

export const quizFormSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(150),
  description: z.string().trim().max(1000).optional(),
  lessonId: z.string().optional(),
  timeLimitMinutes: z
    .number()
    .int()
    .min(1, 'Time limit must be at least 1 minute')
    .max(600)
    .nullable()
    .optional(),
  passingScorePercent: z.number().int().min(0).max(100),
  maxAttempts: z.number().int().min(1).max(100).nullable().optional(),
  shuffleQuestions: z.boolean(),
  shuffleAnswers: z.boolean(),
});

const questionOptionSchema = z.object({
  text: z.string().trim().min(1, 'Option text is required').max(500),
});

const questionBaseFields = {
  questionText: z
    .string()
    .trim()
    .min(3, 'Question text must be at least 3 characters')
    .max(2000),
  points: z.number().int().min(1).max(100),
  explanation: z.string().trim().max(1000).optional(),
};

/**
 * Per-type question form schema. The form UI only renders the fields
 * for the selected type, and the backend enforces the same rules again.
 */
export const questionFormSchema = z
  .discriminatedUnion('type', [
    z.object({
      ...questionBaseFields,
      type: z.literal('multiple_choice'),
      options: z.array(questionOptionSchema).min(2).max(6),
      correctOptionIndex: z.number().int().min(0),
    }),
    z.object({
      ...questionBaseFields,
      type: z.literal('multiple_select'),
      options: z.array(questionOptionSchema).min(2).max(8),
      correctOptionIndexes: z.array(z.number().int().min(0)).min(1).max(8),
    }),
    z.object({
      ...questionBaseFields,
      type: z.literal('true_false'),
      correctBoolean: z.boolean(),
    }),
    z.object({
      ...questionBaseFields,
      type: z.literal('short_answer'),
      correctAnswerText: z.string().trim().min(1).max(500).optional(),
      acceptedKeywords: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
    }),
  ])
  .superRefine((values, context) => {
    if (values.type === 'multiple_choice' && values.correctOptionIndex >= values.options.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correctOptionIndex'],
        message: 'Correct option index is out of range',
      });
    }
    if (values.type === 'multiple_select') {
      if (new Set(values.correctOptionIndexes).size !== values.correctOptionIndexes.length) {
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

export type QuizFormValues = z.infer<typeof quizFormSchema>;
export type QuestionFormValues = z.infer<typeof questionFormSchema>;
