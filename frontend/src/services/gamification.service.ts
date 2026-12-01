import { apiRequest } from '@/lib/api-client';
import type {
  GamificationSummaryResponse,
  LeaderboardResponse,
} from '@/types/api';

/** GET /api/v1/gamification/my — the caller's own points, badges and streak. */
export async function getMyGamificationSummary(): Promise<GamificationSummaryResponse> {
  return apiRequest<GamificationSummaryResponse>('/gamification/my');
}

/** GET /api/v1/gamification/leaderboard — top users by points. */
export async function getLeaderboard(limit = 10): Promise<LeaderboardResponse> {
  return apiRequest<LeaderboardResponse>(`/gamification/leaderboard?limit=${limit}`);
}
