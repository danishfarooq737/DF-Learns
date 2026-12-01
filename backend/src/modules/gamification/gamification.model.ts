import mongoose, { type HydratedDocument, Schema } from 'mongoose';

/**
 * Gamification (engagement group). Points are earned on lesson
 * completion (+10) and quiz pass (+20). One GamificationEvent per
 * (user, kind, sourceId) is the idempotency guard: a double call —
 * a retry, a double-click, a re-run — can never double-award points.
 * Badges: first_lesson, first_quiz, streak_7 (7-day streak).
 * Streak = consecutive UTC days with any lesson completion or quiz pass.
 */
export const LESSON_COMPLETED_POINTS = 10;
export const QUIZ_PASSED_POINTS = 20;
export const STREAK_BADGE_DAYS = 7;

export const GAMIFICATION_BADGES = ['first_lesson', 'first_quiz', 'streak_7'] as const;
export type GamificationBadge = (typeof GAMIFICATION_BADGES)[number];

export const GAMIFICATION_EVENT_KINDS = ['lesson_completed', 'quiz_passed'] as const;
export type GamificationEventKind = (typeof GAMIFICATION_EVENT_KINDS)[number];

export interface UserPointsAttributes {
  user: mongoose.Types.ObjectId;
  points: number;
  lessonsCompletedCount: number;
  quizzesPassedCount: number;
  currentStreak: number;
  longestStreak: number;
  /** UTC date of the last activity day, 'YYYY-MM-DD'. Null before any activity. */
  lastActivityDate: string | null;
  badges: GamificationBadge[];
}

export interface UserPointsDocument extends UserPointsAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type UserPointsModel = mongoose.Model<UserPointsDocument>;

export interface GamificationEventAttributes {
  user: mongoose.Types.ObjectId;
  kind: GamificationEventKind;
  /** Lesson id for lesson_completed, attempt id for quiz_passed. */
  sourceId: mongoose.Types.ObjectId;
  course: mongoose.Types.ObjectId;
  points: number;
}

export interface GamificationEventDocument
  extends GamificationEventAttributes,
    mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type GamificationEventModel = mongoose.Model<GamificationEventDocument>;

/** The public shape of one user's gamification summary. */
export interface GamificationSummaryView {
  user: { id: string; name: string };
  points: number;
  lessonsCompletedCount: number;
  quizzesPassedCount: number;
  currentStreak: number;
  longestStreak: number;
  badges: GamificationBadge[];
}

/** One row of the leaderboard. */
export interface LeaderboardEntryView {
  rank: number;
  user: { id: string; name: string };
  points: number;
  currentStreak: number;
  badges: GamificationBadge[];
}

const userPointsSchema = new Schema<UserPointsDocument, UserPointsModel>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    points: { type: Number, required: true, default: 0, min: 0 },
    lessonsCompletedCount: { type: Number, required: true, default: 0, min: 0 },
    quizzesPassedCount: { type: Number, required: true, default: 0, min: 0 },
    currentStreak: { type: Number, required: true, default: 0, min: 0 },
    longestStreak: { type: Number, required: true, default: 0, min: 0 },
    lastActivityDate: { type: String, default: null },
    badges: { type: [String], required: true, default: [] },
  },
  { timestamps: true },
);

/** One points record per user. */
userPointsSchema.index({ user: 1 }, { unique: true });
/** Leaderboard order: most points first. */
userPointsSchema.index({ points: -1 });

export type UserPointsHydratedDocument = HydratedDocument<UserPointsDocument>;

export const UserPointsModel: UserPointsModel =
  (mongoose.models.UserPoints as UserPointsModel | undefined) ??
  mongoose.model<UserPointsDocument, UserPointsModel>('UserPoints', userPointsSchema);

const gamificationEventSchema = new Schema<GamificationEventDocument, GamificationEventModel>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    kind: {
      type: String,
      required: true,
      enum: GAMIFICATION_EVENT_KINDS,
    },
    sourceId: { type: Schema.Types.ObjectId, required: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    points: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);

/** Idempotency guard: one event per (user, kind, source). */
gamificationEventSchema.index({ user: 1, kind: 1, sourceId: 1 }, { unique: true });

export type GamificationEventHydratedDocument = HydratedDocument<GamificationEventDocument>;

export const GamificationEventModel: GamificationEventModel =
  (mongoose.models.GamificationEvent as GamificationEventModel | undefined) ??
  mongoose.model<GamificationEventDocument, GamificationEventModel>(
    'GamificationEvent',
    gamificationEventSchema,
  );

/** Converts a points record into its public shape. */
export function toGamificationSummaryView(
  record: UserPointsDocument,
  userName: string,
): GamificationSummaryView {
  return {
    user: { id: record.user.toString(), name: userName },
    points: record.points,
    lessonsCompletedCount: record.lessonsCompletedCount,
    quizzesPassedCount: record.quizzesPassedCount,
    currentStreak: record.currentStreak,
    longestStreak: record.longestStreak,
    badges: [...record.badges],
  };
}

/** An empty summary for a user with no activity yet. */
export function emptyGamificationSummaryView(
  userId: string,
  userName: string,
): GamificationSummaryView {
  return {
    user: { id: userId, name: userName },
    points: 0,
    lessonsCompletedCount: 0,
    quizzesPassedCount: 0,
    currentStreak: 0,
    longestStreak: 0,
    badges: [],
  };
}
