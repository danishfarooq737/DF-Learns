import { z } from 'zod';
import { isObjectId } from '../../utils/ids';
import { LESSON_TYPES, isAllowedVideoHost } from './lesson.model';

/**
 * Zod schemas for sections and lessons. Lesson content is validated
 * according to its type (cross-field check in `lessonContentSchema`):
 * - video: https URL on an allowlisted video host (YouTube/Vimeo)
 * - resource / external: any https URL (no javascript:/data: schemes)
 * - text: the lesson body itself (plain text, never rendered as HTML)
 */

const objectIdArraySchema = z
  .array(z.string().refine((value) => isObjectId(value), 'Every id must be valid'))
  .min(1, 'Provide at least one id')
  .refine(
    (ids) => new Set(ids).size === ids.length,
    'Ids must not contain duplicates',
  );

export const createSectionSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(150),
});

export const updateSectionSchema = z
  .object({
    title: z.string().trim().min(2).max(150).optional(),
  })
  .strict()
  .refine((values) => Object.keys(values).length > 0, 'Provide at least one field to update');

export const reorderSectionsSchema = z.object({
  sectionIds: objectIdArraySchema,
});

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function isVideoUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && isAllowedVideoHost(url.hostname);
  } catch {
    return false;
  }
}

const lessonContentSchema = z
  .object({
    title: z.string().trim().min(2, 'Title must be at least 2 characters').max(150),
    description: z.string().trim().max(1000).optional(),
    type: z.enum(LESSON_TYPES),
    content: z.string().min(1, 'Content is required').max(100000),
    durationSeconds: z.number().int().min(0).max(24 * 60 * 60),
  })
  .superRefine((values, context) => {
    if (values.type === 'video' && !isVideoUrl(values.content)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['content'],
        message: 'Video lessons must link to an https YouTube or Vimeo URL',
      });
    }
    if (
      (values.type === 'resource' || values.type === 'external') &&
      !isHttpsUrl(values.content)
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['content'],
        message: 'Content must be an https URL',
      });
    }
  });

export const createLessonSchema = lessonContentSchema;

export const updateLessonSchema = z
  .object({
    title: z.string().trim().min(2).max(150).optional(),
    description: z.string().trim().max(1000).optional(),
    type: z.enum(LESSON_TYPES).optional(),
    content: z.string().min(1).max(100000).optional(),
    durationSeconds: z.number().int().min(0).max(24 * 60 * 60).optional(),
  })
  .strict()
  .refine((values) => Object.keys(values).length > 0, 'Provide at least one field to update')
  .superRefine((values, context) => {
    // When both type and content change, validate the new pair together.
    if (values.type === 'video' && values.content !== undefined && !isVideoUrl(values.content)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['content'],
        message: 'Video lessons must link to an https YouTube or Vimeo URL',
      });
    }
    if (
      (values.type === 'resource' || values.type === 'external') &&
      values.content !== undefined &&
      !isHttpsUrl(values.content)
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['content'],
        message: 'Content must be an https URL',
      });
    }
  });

export const reorderLessonsSchema = z.object({
  lessonIds: objectIdArraySchema,
});

export type CreateSectionInput = z.infer<typeof createSectionSchema>;
export type UpdateSectionInput = z.infer<typeof updateSectionSchema>;
export type ReorderSectionsInput = z.infer<typeof reorderSectionsSchema>;
export type CreateLessonInput = z.infer<typeof createLessonSchema>;
export type UpdateLessonInput = z.infer<typeof updateLessonSchema>;
export type ReorderLessonsInput = z.infer<typeof reorderLessonsSchema>;
