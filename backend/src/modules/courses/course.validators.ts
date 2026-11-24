import { z } from 'zod';
import { isObjectId } from '../../utils/ids';
import { COURSE_DIFFICULTIES, COURSE_STATUSES } from './course.model';

/**
 * Zod schemas for every course endpoint. Validation runs in middleware
 * before any business logic, so services only ever receive valid data.
 * `status` and `instructor` are deliberately absent from the update
 * schema — status changes go through the workflow endpoints only, and the
 * instructor is always the authenticated user.
 */

const httpsUrlSchema = z
  .string()
  .trim()
  .url('Must be a valid URL')
  .refine((value) => value.startsWith('https://'), 'URL must use https');

const stringArraySchema = (maxItems: number, maxLength: number) =>
  z
    .array(z.string().trim().min(1).max(maxLength))
    .max(maxItems)
    .default([]);

const courseFields = {
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(150),
  description: z
    .string()
    .trim()
    .min(10, 'Description must be at least 10 characters')
    .max(5000),
  thumbnailUrl: httpsUrlSchema.optional(),
  categoryId: z
    .string()
    .refine((value) => isObjectId(value), 'Category must be a valid id'),
  difficulty: z.enum(COURSE_DIFFICULTIES).default('beginner'),
  language: z.string().trim().min(2).max(50).default('English'),
  learningObjectives: stringArraySchema(20, 200),
  prerequisites: stringArraySchema(20, 200),
  tags: stringArraySchema(10, 50),
  price: z.number().min(0, 'Price cannot be negative').max(100000).default(0),
};

export const createCourseSchema = z.object(courseFields).strict();

export const updateCourseSchema = z
  .object({
    title: courseFields.title.optional(),
    description: courseFields.description.optional(),
    thumbnailUrl: httpsUrlSchema.optional(),
    categoryId: courseFields.categoryId.optional(),
    difficulty: courseFields.difficulty.optional(),
    language: courseFields.language.optional(),
    learningObjectives: courseFields.learningObjectives.optional(),
    prerequisites: courseFields.prerequisites.optional(),
    tags: courseFields.tags.optional(),
    price: courseFields.price.optional(),
  })
  .strict()
  .refine((values) => Object.keys(values).length > 0, 'Provide at least one field to update');

export const courseListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  category: z.string().trim().max(100).optional(),
  difficulty: z.enum(COURSE_DIFFICULTIES).optional(),
  price: z.enum(['free', 'paid']).optional(),
  sort: z.enum(['newest', 'oldest', 'title', 'priceAsc', 'priceDesc']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const instructorCourseListQuerySchema = z.object({
  status: z.enum(COURSE_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const adminCourseListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(COURSE_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

/** Rejecting a submitted course requires a reason the instructor can act on. */
export const rejectCourseSchema = z.object({
  reason: z.string().trim().min(10, 'Rejection reason must be at least 10 characters').max(1000),
});

export type CreateCourseInput = z.infer<typeof createCourseSchema>;
export type UpdateCourseInput = z.infer<typeof updateCourseSchema>;
export type CourseListQuery = z.infer<typeof courseListQuerySchema>;
export type InstructorCourseListQuery = z.infer<typeof instructorCourseListQuerySchema>;
export type AdminCourseListQuery = z.infer<typeof adminCourseListQuerySchema>;
export type RejectCourseInput = z.infer<typeof rejectCourseSchema>;
