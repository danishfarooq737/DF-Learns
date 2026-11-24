import { z } from 'zod';
import { isObjectId } from '../../utils/ids';
import { AI_QUIZ_DIFFICULTIES } from '../../services/ai/aiProvider';

/**
 * Zod schemas for every AI endpoint. Validation runs in middleware
 * before any business logic, so services only ever receive valid data.
 */

/** POST /api/v1/courses/:courseId/ai/generate-quiz — instructor/admin only. */
export const generateQuizSchema = z
  .object({
    lessonId: z.string().refine((value) => isObjectId(value), 'Lesson must be a valid id'),
    questionCount: z.number().int().min(1).max(10).default(5),
    difficulty: z.enum(AI_QUIZ_DIFFICULTIES).default('beginner'),
    title: z.string().trim().min(3).max(150).optional(),
  })
  .strict();

/** POST /api/v1/ai/assistant/chat — enrolled students only. */
export const assistantChatSchema = z
  .object({
    question: z.string().trim().min(1, 'Ask a question').max(2000),
    courseId: z
      .string()
      .refine((value) => isObjectId(value), 'Course must be a valid id')
      .optional(),
  })
  .strict();

export type GenerateQuizInput = z.infer<typeof generateQuizSchema>;
export type AssistantChatInput = z.infer<typeof assistantChatSchema>;
