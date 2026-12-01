import { z } from 'zod';

/**
 * Zod schemas for the analytics endpoints. Validation runs in
 * middleware before any business logic, so services only receive valid
 * data.
 */

/** Trends window: 1–90 days, default 30. */
export const trendsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(30),
});

export type TrendsQuery = z.infer<typeof trendsQuerySchema>;

/** Best-sellers list: 1–20 rows, default 5. */
export const bestSellersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(5),
});

export type BestSellersQuery = z.infer<typeof bestSellersQuerySchema>;

/** Stuck-lessons list: 1–50 rows, default 10 (lowest completion first). */
export const stuckLessonsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export type StuckLessonsQuery = z.infer<typeof stuckLessonsQuerySchema>;

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
  .refine((value) => !Number.isNaN(new Date(`${value}T00:00:00.000Z`).getTime()), 'Invalid date');

/**
 * Enrollment trends over an explicit date range (max 90 days, end not
 * before start). Defaults: the last 30 days ending today.
 */
export const enrollmentTrendsQuerySchema = z
  .object({
    startDate: dateStringSchema.optional(),
    endDate: dateStringSchema.optional(),
  })
  .transform((values) => {
    const today = new Date();
    const defaultEnd = today.toISOString().slice(0, 10);
    const defaultStartDate = new Date(today.getTime() - 29 * 24 * 60 * 60 * 1000);
    const defaultStart = defaultStartDate.toISOString().slice(0, 10);
    return {
      startDate: values.startDate ?? defaultStart,
      endDate: values.endDate ?? defaultEnd,
    };
  })
  .refine(
    (values) => values.startDate <= values.endDate,
    'startDate must not be after endDate',
  )
  .refine((values) => {
    const spanDays =
      Math.round(
        (new Date(`${values.endDate}T00:00:00.000Z`).getTime() -
          new Date(`${values.startDate}T00:00:00.000Z`).getTime()) /
          (24 * 60 * 60 * 1000),
      ) + 1;
    return spanDays <= 90;
  }, 'Date range must be at most 90 days');

export type EnrollmentTrendsQuery = z.infer<typeof enrollmentTrendsQuerySchema>;
