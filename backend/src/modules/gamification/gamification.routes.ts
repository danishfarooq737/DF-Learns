import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { validateQuery } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { getLeaderboard, getMySummary } from './gamification.controller';
import { leaderboardQuerySchema } from './gamification.validators';

/**
 * Gamification routes, mounted under /api/v1/gamification. Both routes
 * are authenticated; the summary is always the caller's own, and the
 * leaderboard shows names + points only (no private data).
 */
export const gamificationRoutes = Router();

gamificationRoutes.get(
  '/my',
  asyncHandler(authenticate),
  asyncHandler(getMySummary),
);

gamificationRoutes.get(
  '/leaderboard',
  asyncHandler(authenticate),
  validateQuery(leaderboardQuerySchema),
  asyncHandler(getLeaderboard),
);
