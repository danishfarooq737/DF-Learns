import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { requireAuthenticatedUserId } from '../../utils/requestUser';
import {
  getLeaderboard as getLeaderboardService,
  getMySummary as getMySummaryService,
} from './gamification.service';
import type { LeaderboardQuery } from './gamification.validators';

/** GET /api/v1/gamification/my — the caller's own points, badges and streak. */
export async function getMySummary(request: Request, response: Response): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const result = await getMySummaryService(userId);
  sendSuccess(response, 200, { summary: result }, 'Gamification summary retrieved');
}

/** GET /api/v1/gamification/leaderboard — top users by points. */
export async function getLeaderboard(request: Request, response: Response): Promise<void> {
  const query = request.validatedQuery as LeaderboardQuery;
  const result = await getLeaderboardService(query.limit);
  sendSuccess(response, 200, { leaderboard: result }, 'Leaderboard retrieved');
}
