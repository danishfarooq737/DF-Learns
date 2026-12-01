import { Flame, Medal, Trophy } from 'lucide-react';
import type { ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { getLeaderboard, getMyGamificationSummary } from '@/services/gamification.service';

/** Human-readable badge labels. Unknown badge ids fall back to the raw id. */
function badgeLabel(badge: string): string {
  if (badge === 'first_lesson') {
    return 'First lesson completed';
  }
  if (badge === 'first_quiz') {
    return 'First quiz passed';
  }
  if (badge === 'streak_7') {
    return '7-day streak';
  }
  return badge;
}

function StatCard({
  title,
  value,
  description,
}: {
  title: string;
  value: string;
  description: string;
}): ReactElement {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="font-display text-3xl font-bold">{value}</p>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}

/**
 * Gamification — the student's own points, badges and streak, plus the
 * leaderboard of top learners by points. Points: +10 per lesson
 * completed, +20 per quiz passed.
 */
export function GamificationPage(): ReactElement {
  const summaryQuery = useQuery({
    queryKey: ['gamification', 'my'],
    queryFn: () => getMyGamificationSummary(),
    retry: false,
  });
  const leaderboardQuery = useQuery({
    queryKey: ['gamification', 'leaderboard'],
    queryFn: () => getLeaderboard(10),
    retry: false,
  });

  if (summaryQuery.isPending || leaderboardQuery.isPending) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Achievements</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Your points, badges, streak and the leaderboard.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3" aria-label="Loading achievements">
          {[0, 1, 2].map((skeletonIndex) => (
            <Skeleton key={skeletonIndex} className="h-28 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (
    summaryQuery.isError ||
    summaryQuery.data === undefined ||
    leaderboardQuery.isError ||
    leaderboardQuery.data === undefined
  ) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Achievements</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Your points, badges, streak and the leaderboard.
          </p>
        </div>
        <EmptyState
          icon={Trophy}
          title="Could not load your achievements"
          description="Something went wrong while loading your achievements. Please try again."
          action={
            <Button
              onClick={() => {
                void summaryQuery.refetch();
                void leaderboardQuery.refetch();
              }}
            >
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  const summary = summaryQuery.data.summary;
  const leaderboard = leaderboardQuery.data.leaderboard;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Achievements</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Your points, badges, streak and the leaderboard.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Points"
          value={String(summary.points)}
          description="10 per lesson completed, 20 per quiz passed."
        />
        <StatCard
          title="Current streak"
          value={`${String(summary.currentStreak)} ${summary.currentStreak === 1 ? 'day' : 'days'}`}
          description={`Longest streak: ${String(summary.longestStreak)} ${summary.longestStreak === 1 ? 'day' : 'days'}.`}
        />
        <StatCard
          title="Progress"
          value={`${String(summary.lessonsCompletedCount)} lessons · ${String(summary.quizzesPassedCount)} quizzes`}
          description="Lessons completed and quizzes passed."
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Medal className="size-5 text-primary" aria-hidden="true" />
            Badges
          </CardTitle>
        </CardHeader>
        <CardContent>
          {summary.badges.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No badges yet — complete your first lesson to earn one.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {summary.badges.map((badge) => (
                <Badge key={badge} variant="secondary">
                  {badgeLabel(badge)}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Trophy className="size-5 text-primary" aria-hidden="true" />
            Leaderboard
          </CardTitle>
        </CardHeader>
        <CardContent>
          {leaderboard.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No one has earned points yet — complete a lesson to take the lead.
            </p>
          ) : (
            <ol className="space-y-2">
              {leaderboard.map((entry) => (
                <li
                  key={entry.user.id}
                  className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="w-6 shrink-0 text-center text-sm font-bold">
                      {entry.rank}
                    </span>
                    <span className="truncate text-sm font-medium">{entry.user.name}</span>
                    {entry.currentStreak > 0 ? (
                      <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                        <Flame className="size-3.5" aria-hidden="true" />
                        {entry.currentStreak}
                      </span>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-sm font-semibold">
                    {entry.points} pts
                  </span>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
