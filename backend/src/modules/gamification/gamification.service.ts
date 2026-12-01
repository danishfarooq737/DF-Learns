import mongoose from 'mongoose';
import { findUserById } from '../users/user.repository';
import {
  emptyGamificationSummaryView,
  LESSON_COMPLETED_POINTS,
  QUIZ_PASSED_POINTS,
  STREAK_BADGE_DAYS,
  toGamificationSummaryView,
  type GamificationBadge,
  type GamificationEventKind,
  type GamificationSummaryView,
  type LeaderboardEntryView,
  type UserPointsDocument,
} from './gamification.model';
import {
  createEvent,
  createUserPoints,
  findEvent,
  findUserPoints,
  listTopUserPoints,
  saveUserPoints,
} from './gamification.repository';

/**
 * Gamification (engagement group). Points: +10 per lesson completed,
 * +20 per quiz passed. Badges: first_lesson, first_quiz, streak_7.
 * Streak = consecutive UTC days with any lesson completion or quiz
 * pass. Every award is idempotent: one GamificationEvent per
 * (user, kind, sourceId) — a double call returns the current summary
 * without awarding twice.
 *
 * WIRING (coordinator): these functions are NOT called from the
 * enrollment / quiz modules yet — those files are owned by other
 * builders. Call them from:
 * - updateLessonProgress (enrollment.service.ts), when a lesson flips
 *   to completed: recordLessonCompleted(studentId, courseId, lessonId)
 * - submitAttempt (quiz.service.ts), when the attempt closes passed:
 *   recordQuizPassed(studentId, courseId, quizId, attemptId,
 *   attempt.percentage, quiz.passingScorePercent)
 * Both calls are safe to repeat and must never throw into the caller:
 * wrap them in try/catch at the call site (or let them log) so a
 * gamification failure never breaks a progress save or a quiz submit.
 */

/** True when the error is a MongoDB duplicate-key violation (code 11000). */
function isDuplicateKeyError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate = error as { code?: unknown };
  return candidate.code === 11000;
}

/** The UTC day of a date as 'YYYY-MM-DD' (streaks are computed in UTC). */
export function toUtcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The UTC day before the given day key, as 'YYYY-MM-DD'. */
function previousUtcDayKey(dayKey: string): string {
  const day = new Date(`${dayKey}T00:00:00.000Z`);
  const previousDay = new Date(day.getTime() - 24 * 60 * 60 * 1000);
  return previousDay.toISOString().slice(0, 10);
}

/** Loads the display name for one user id. */
async function loadUserName(userId: string): Promise<string> {
  const user = await findUserById(userId);
  return user === null ? 'Unknown user' : user.name;
}

/**
 * Loads the caller's points record, creating it when missing. A
 * duplicate-key means a concurrent request created it first — the
 * existing record is returned instead of a 500.
 */
async function findOrCreateUserPoints(userId: string): Promise<UserPointsDocument> {
  const existing = await findUserPoints(userId);
  if (existing !== null) {
    return existing;
  }
  try {
    return await createUserPoints(userId);
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const createdByOtherRequest = await findUserPoints(userId);
      if (createdByOtherRequest !== null) {
        return createdByOtherRequest;
      }
    }
    throw error;
  }
}

/** Adds a badge when it is not already held. */
function grantBadge(record: UserPointsDocument, badge: GamificationBadge): void {
  if (!record.badges.includes(badge)) {
    record.badges.push(badge);
  }
}

/**
 * Advances the streak for an activity on `activityDayKey` (UTC).
 * Same day → unchanged; yesterday → +1; any earlier day → restart at 1.
 * Also updates the longest streak.
 */
function advanceStreak(record: UserPointsDocument, activityDayKey: string): void {
  if (record.lastActivityDate === activityDayKey) {
    return;
  }
  if (record.lastActivityDate === previousUtcDayKey(activityDayKey)) {
    record.currentStreak += 1;
  } else {
    record.currentStreak = 1;
  }
  record.lastActivityDate = activityDayKey;
  if (record.currentStreak > record.longestStreak) {
    record.longestStreak = record.currentStreak;
  }
  if (record.currentStreak >= STREAK_BADGE_DAYS) {
    grantBadge(record, 'streak_7');
  }
}

/**
 * Awards points for one event, idempotently. When the event already
 * exists (same user + kind + source), the existing summary is returned
 * and nothing is awarded. `activityDate` defaults to now; it is an
 * explicit parameter so streak logic is testable across days.
 */
async function awardPoints(
  userId: string,
  kind: GamificationEventKind,
  sourceId: string,
  courseId: string,
  pointsAwarded: number,
  activityDate: Date,
): Promise<GamificationSummaryView> {
  const existingEvent = await findEvent(userId, kind, sourceId);
  if (existingEvent !== null) {
    const record = await findOrCreateUserPoints(userId);
    return toGamificationSummaryView(record, await loadUserName(userId));
  }
  try {
    await createEvent({
      user: new mongoose.Types.ObjectId(userId),
      kind,
      sourceId: new mongoose.Types.ObjectId(sourceId),
      course: new mongoose.Types.ObjectId(courseId),
      points: pointsAwarded,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      // A concurrent award won the race — the event exists now.
      const record = await findOrCreateUserPoints(userId);
      return toGamificationSummaryView(record, await loadUserName(userId));
    }
    throw error;
  }
  const record = await findOrCreateUserPoints(userId);
  record.points += pointsAwarded;
  if (kind === 'lesson_completed') {
    record.lessonsCompletedCount += 1;
    if (record.lessonsCompletedCount === 1) {
      grantBadge(record, 'first_lesson');
    }
  } else {
    record.quizzesPassedCount += 1;
    if (record.quizzesPassedCount === 1) {
      grantBadge(record, 'first_quiz');
    }
  }
  advanceStreak(record, toUtcDayKey(activityDate));
  await saveUserPoints(record);
  return toGamificationSummaryView(record, await loadUserName(userId));
}

/**
 * Hook for lesson completion. Call from updateLessonProgress when a
 * lesson flips to completed. Idempotent per (user, lesson): calling it
 * twice for the same lesson awards +10 exactly once.
 */
export async function recordLessonCompleted(
  userId: string,
  courseId: string,
  lessonId: string,
  activityDate: Date = new Date(),
): Promise<GamificationSummaryView> {
  return awardPoints(
    userId,
    'lesson_completed',
    lessonId,
    courseId,
    LESSON_COMPLETED_POINTS,
    activityDate,
  );
}

/**
 * Hook for a passed quiz. Call from submitAttempt when the attempt
 * closes with passed === true. Idempotent per (user, quiz attempt):
 * calling it twice for the same attempt awards +20 exactly once.
 * Returns null when the attempt did not pass (no points, no badge,
 * no streak day) — the caller may call it unconditionally with the
 * scored percentage and passing score.
 */
export async function recordQuizPassed(
  userId: string,
  courseId: string,
  quizId: string,
  attemptId: string,
  percentage: number,
  passingScorePercent: number,
  activityDate: Date = new Date(),
): Promise<GamificationSummaryView | null> {
  if (percentage < passingScorePercent) {
    return null;
  }
  void quizId;
  return awardPoints(
    userId,
    'quiz_passed',
    attemptId,
    courseId,
    QUIZ_PASSED_POINTS,
    activityDate,
  );
}

/** GET /api/v1/gamification/my — the caller's own summary (zeros when new). */
export async function getMySummary(userId: string): Promise<GamificationSummaryView> {
  const record = await findUserPoints(userId);
  if (record === null) {
    return emptyGamificationSummaryView(userId, await loadUserName(userId));
  }
  return toGamificationSummaryView(record, await loadUserName(userId));
}

/** GET /api/v1/gamification/leaderboard — top users by points. */
export async function getLeaderboard(limit: number): Promise<LeaderboardEntryView[]> {
  const records = await listTopUserPoints(limit);
  const entries: LeaderboardEntryView[] = [];
  for (const [index, record] of records.entries()) {
    entries.push({
      rank: index + 1,
      user: { id: record.user.toString(), name: await loadUserName(record.user.toString()) },
      points: record.points,
      currentStreak: record.currentStreak,
      badges: [...record.badges],
    });
  }
  return entries;
}
