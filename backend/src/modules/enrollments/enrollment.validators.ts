import { z } from 'zod';
import { ENROLLMENT_STATUSES } from './enrollment.model';
import { LESSON_PROGRESS_STATUSES } from '../progress/lessonProgress.model';

/**
 * Zod schemas for every enrollment + progress endpoint. Validation runs
 * in middleware before any business logic, so services only ever receive
 * valid data.
 */

const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
};

/** GET /api/v1/enrollments/my — the student's own enrollments. */
export const myEnrollmentListQuerySchema = z.object({
  status: z.enum(ENROLLMENT_STATUSES).optional(),
  ...paginationQuery,
});

/** GET /api/v1/courses/:courseId/enrollments — a course's roster. */
export const courseEnrollmentListQuerySchema = z.object({
  status: z.enum(ENROLLMENT_STATUSES).optional(),
  ...paginationQuery,
});

/**
 * POST /api/v1/courses/:courseId/lessons/:lessonId/progress — at least
 * one of status / lastPositionSeconds must be present. `not_started`
 * lets a student reset a lesson; `completed` stamps completedAt.
 */
export const progressUpdateSchema = z
  .object({
    status: z.enum(LESSON_PROGRESS_STATUSES).optional(),
    lastPositionSeconds: z.number().int().min(0).max(24 * 60 * 60).optional(),
  })
  .strict()
  .refine(
    (values) => values.status !== undefined || values.lastPositionSeconds !== undefined,
    'Provide a status or a playback position to update',
  );

export type MyEnrollmentListQuery = z.infer<typeof myEnrollmentListQuerySchema>;
export type CourseEnrollmentListQuery = z.infer<typeof courseEnrollmentListQuerySchema>;
export type ProgressUpdateInput = z.infer<typeof progressUpdateSchema>;
