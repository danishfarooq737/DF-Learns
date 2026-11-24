import { z } from 'zod';

/**
 * Client-side form validation schemas. These mirror the backend Zod
 * validators so users get instant feedback; the backend still validates
 * everything again and is the final authority.
 */

const httpsUrlSchema = z
  .string()
  .trim()
  .url('Enter a valid URL')
  .refine(
    (value) => {
      try {
        return new URL(value).protocol === 'https:';
      } catch {
        return false;
      }
    },
    'URL must use https',
  );

const stringListSchema = (maxItems: number, maxLength: number) =>
  z.array(z.string().trim().min(1).max(maxLength)).max(maxItems);

export const courseFormSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(150),
  description: z
    .string()
    .trim()
    .min(10, 'Description must be at least 10 characters')
    .max(5000),
  thumbnailUrl: httpsUrlSchema.optional().or(z.literal('')),
  categoryId: z.string().min(1, 'Choose a category'),
  difficulty: z.enum(['beginner', 'intermediate', 'advanced']),
  language: z.string().trim().min(2, 'Language is required').max(50),
  learningObjectives: stringListSchema(20, 200),
  prerequisites: stringListSchema(20, 200),
  tags: stringListSchema(10, 50),
  price: z.number().min(0, 'Price cannot be negative').max(100000),
});

export const sectionFormSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(150),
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
    const allowedHosts = ['youtube.com', 'www.youtube.com', 'youtu.be', 'vimeo.com', 'player.vimeo.com'];
    return (
      url.protocol === 'https:' &&
      allowedHosts.some(
        (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
      )
    );
  } catch {
    return false;
  }
}

export const lessonFormSchema = z
  .object({
    title: z.string().trim().min(2, 'Title must be at least 2 characters').max(150),
    description: z.string().trim().max(1000).optional(),
    type: z.enum(['video', 'text', 'resource', 'external']),
    content: z.string().min(1, 'Content is required').max(100000),
    durationSeconds: z.number().int().min(0, 'Duration cannot be negative').max(24 * 60 * 60),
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

export const categoryFormSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  description: z.string().trim().max(500).optional(),
});

export type CourseFormValues = z.infer<typeof courseFormSchema>;
export type SectionFormValues = z.infer<typeof sectionFormSchema>;
export type LessonFormValues = z.infer<typeof lessonFormSchema>;
export type CategoryFormValues = z.infer<typeof categoryFormSchema>;
