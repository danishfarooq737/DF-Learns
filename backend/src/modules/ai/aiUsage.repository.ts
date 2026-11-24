import mongoose from 'mongoose';
import { AiUsageModel, type AiFeature, type AiUsageSummaryEntry } from './aiUsage.model';

/** One request row per AI call (append-only usage log). */
export async function recordAiUsage(
  userId: string,
  feature: AiFeature,
  tokensUsed: number | null,
): Promise<void> {
  await AiUsageModel.create({
    user: new mongoose.Types.ObjectId(userId),
    feature,
    tokensUsed,
  });
}

/** Requests by one user for one feature inside the last `windowMs` milliseconds. */
export async function countRecentUsage(
  userId: string,
  feature: AiFeature,
  windowMs: number,
): Promise<number> {
  const windowStart = new Date(Date.now() - windowMs);
  return AiUsageModel.countDocuments({
    user: new mongoose.Types.ObjectId(userId),
    feature,
    createdAt: { $gte: windowStart },
  }).exec();
}

/** The oldest request inside the current window (for the 429 retry-after). */
export async function findOldestUsageInWindow(
  userId: string,
  feature: AiFeature,
  windowMs: number,
): Promise<Date | null> {
  const windowStart = new Date(Date.now() - windowMs);
  const row = await AiUsageModel.findOne({
    user: new mongoose.Types.ObjectId(userId),
    feature,
    createdAt: { $gte: windowStart },
  })
    .sort({ createdAt: 1 })
    .select('createdAt')
    .lean()
    .exec();
  return row === null ? null : row.createdAt;
}

interface UsageAggregateRow {
  _id: AiFeature;
  requestCount: number;
  tokensUsed: number | null;
  lastUsedAt: Date | null;
}

/** Groups one user's usage by feature: request counts plus summed reported tokens. */
export async function summarizeUsageByUser(userId: string): Promise<AiUsageSummaryEntry[]> {
  const rows = await AiUsageModel.aggregate<UsageAggregateRow>([
    { $match: { user: new mongoose.Types.ObjectId(userId) } },
    {
      $group: {
        _id: '$feature',
        requestCount: { $sum: 1 },
        tokensUsed: { $sum: '$tokensUsed' },
        lastUsedAt: { $max: '$createdAt' },
      },
    },
    { $sort: { _id: 1 } },
  ]).exec();
  return rows.map((row) => ({
    feature: row._id,
    requestCount: row.requestCount,
    tokensUsed: row.tokensUsed,
    lastUsedAt: row.lastUsedAt === null ? null : row.lastUsedAt.toISOString(),
  }));
}

interface AdminUsageAggregateRow extends UsageAggregateRow {
  /** The distinct users behind the feature total (an array from $addToSet). */
  uniqueUsers: mongoose.Types.ObjectId[];
}

/** Admin aggregate: per-feature totals across all users. */
export async function summarizeUsageForAdmin(): Promise<
  Array<AiUsageSummaryEntry & { uniqueUsers: number }>
> {
  const rows = await AiUsageModel.aggregate<AdminUsageAggregateRow>([
    {
      $group: {
        _id: '$feature',
        requestCount: { $sum: 1 },
        tokensUsed: { $sum: '$tokensUsed' },
        lastUsedAt: { $max: '$createdAt' },
        uniqueUsers: { $addToSet: '$user' },
      },
    },
    { $sort: { _id: 1 } },
  ]).exec();
  return rows.map((row) => ({
    feature: row._id,
    requestCount: row.requestCount,
    tokensUsed: row.tokensUsed,
    lastUsedAt: row.lastUsedAt === null ? null : row.lastUsedAt.toISOString(),
    uniqueUsers: row.uniqueUsers.length,
  }));
}
