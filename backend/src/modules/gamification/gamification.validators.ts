import { z } from 'zod';

/**
 * Zod schemas for the gamification endpoints. Validation runs in
 * middleware before any business logic, so services only receive valid
 * data.
 */

/** GET /api/v1/gamification/leaderboard — top users, 1–50, default 10. */
export const leaderboardQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export type LeaderboardQuery = z.infer<typeof leaderboardQuerySchema>;
