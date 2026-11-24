import mongoose, { type HydratedDocument, Schema } from 'mongoose';

/** The AI features that consume provider calls (brief §6F). */
export const AI_FEATURES = ['quiz_generation', 'lesson_summary', 'assistant_chat'] as const;

export type AiFeature = (typeof AI_FEATURES)[number];

export interface AiUsageAttributes {
  user: mongoose.Types.ObjectId;
  feature: AiFeature;
  /**
   * Tokens the provider reported for this call, or null when the
   * provider reported none. Token counts are never fabricated: null
   * means unknown, not zero.
   */
  tokensUsed?: number | null | undefined;
}

export interface AiUsageDocument extends AiUsageAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type AiUsageModel = mongoose.Model<AiUsageDocument>;

/** One row per AI request (append-only). Summaries group rows by feature and sum request counts. */
export interface AiUsageSummaryEntry {
  feature: AiFeature;
  /** Number of requests (rows) in this feature. */
  requestCount: number;
  /** Sum of reported tokens; null when no request in the group reported tokens. */
  tokensUsed: number | null;
  lastUsedAt: string | null;
}

const aiUsageSchema = new Schema<AiUsageDocument, AiUsageModel>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    feature: { type: String, enum: AI_FEATURES, required: true },
    tokensUsed: { type: Number, required: false, min: 0, default: null },
  },
  { timestamps: true },
);

/** Rate-limit counts and per-user summaries both read this index. */
aiUsageSchema.index({ user: 1, feature: 1, createdAt: -1 });
/** Admin aggregate reads by feature. */
aiUsageSchema.index({ feature: 1, createdAt: -1 });

export type AiUsageHydratedDocument = HydratedDocument<AiUsageDocument>;

export const AiUsageModel: AiUsageModel =
  (mongoose.models.AiUsage as AiUsageModel | undefined) ??
  mongoose.model<AiUsageDocument, AiUsageModel>('AiUsage', aiUsageSchema);
