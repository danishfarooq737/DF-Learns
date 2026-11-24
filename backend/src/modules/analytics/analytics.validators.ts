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
