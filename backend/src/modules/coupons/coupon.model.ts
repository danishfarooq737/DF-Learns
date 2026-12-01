import mongoose, { type HydratedDocument, Schema } from 'mongoose';

/**
 * A discount code. Either a percentage off (1–100) or a fixed amount
 * off, never both. `usedCount` increments only when a code is actually
 * applied (POST /coupons/apply) — validating/previewing a code never
 * consumes a use. `usageLimit` null means unlimited.
 */
export const COUPON_TYPES = ['percentage', 'fixed'] as const;

export type CouponType = (typeof COUPON_TYPES)[number];

export interface CouponAttributes {
  /** Stored upper-cased; codes are case-insensitive for students. */
  code: string;
  type: CouponType;
  /** Percentage (1–100) or fixed amount, depending on `type`. */
  value: number;
  expiresAt: Date;
  /** Null = no usage limit. */
  usageLimit: number | null;
  usedCount: number;
  active: boolean;
  createdBy: mongoose.Types.ObjectId;
}

export interface CouponDocument extends CouponAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type CouponModel = mongoose.Model<CouponDocument>;

/** The public shape of a coupon (admin views). */
export interface CouponView {
  id: string;
  code: string;
  type: CouponType;
  value: number;
  expiresAt: string;
  usageLimit: number | null;
  usedCount: number;
  /** Null when usage is unlimited. */
  remainingUses: number | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** What a successful validation / application returns to a student. */
export interface CouponValidationView {
  code: string;
  type: CouponType;
  value: number;
  originalPrice: number;
  discountAmount: number;
  discountedPrice: number;
}

const couponSchema = new Schema<CouponDocument, CouponModel>(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 3,
      maxlength: 30,
    },
    type: { type: String, enum: COUPON_TYPES, required: true },
    value: { type: Number, required: true, min: 0 },
    expiresAt: { type: Date, required: true },
    usageLimit: { type: Number, required: false, default: null, min: 1 },
    usedCount: { type: Number, required: true, default: 0, min: 0 },
    active: { type: Boolean, required: true, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

couponSchema.index({ code: 1 }, { unique: true });
couponSchema.index({ active: 1, expiresAt: 1 });

export type CouponHydratedDocument = HydratedDocument<CouponDocument>;

export const CouponModel: CouponModel =
  (mongoose.models.Coupon as CouponModel | undefined) ??
  mongoose.model<CouponDocument, CouponModel>('Coupon', couponSchema);

/** Converts a coupon document into its public shape. */
export function toCouponView(coupon: CouponDocument): CouponView {
  return {
    id: coupon.id as string,
    code: coupon.code,
    type: coupon.type,
    value: coupon.value,
    expiresAt: coupon.expiresAt.toISOString(),
    usageLimit: coupon.usageLimit,
    usedCount: coupon.usedCount,
    remainingUses:
      coupon.usageLimit === null ? null : Math.max(coupon.usageLimit - coupon.usedCount, 0),
    active: coupon.active,
    createdAt: coupon.createdAt.toISOString(),
    updatedAt: coupon.updatedAt.toISOString(),
  };
}
