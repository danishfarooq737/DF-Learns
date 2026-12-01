import mongoose from 'mongoose';
import {
  badRequestError,
  conflictError,
  notFoundError,
} from '../../utils/appError';
import { assertObjectId } from '../../utils/ids';
import {
  buildPaginationMeta,
  buildPaginationParams,
  type PaginationMeta,
} from '../../utils/pagination';
import {
  countCoupons,
  createCoupon as createCouponRecord,
  deleteCouponById,
  findCouponByCode,
  findCouponById,
  listCoupons,
  saveCoupon,
} from './coupon.repository';
import {
  toCouponView,
  type CouponValidationView,
  type CouponView,
} from './coupon.model';
import type {
  CouponListQuery,
  CreateCouponInput,
  UpdateCouponInput,
  ValidateCouponInput,
} from './coupon.validators';

export interface CouponListView {
  coupons: CouponView[];
  pagination: PaginationMeta;
}

/** True when the error is a MongoDB duplicate-key violation (code 11000). */
function isDuplicateKeyError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate = error as { code?: unknown };
  return candidate.code === 11000;
}

/** Rounds a money amount to two decimal places. */
function roundToCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/** Loads a coupon document or 404s. Invalid ids are 404s, never 500s. */
async function loadCouponOrThrow(couponId: string) {
  const coupon = await findCouponById(assertObjectId(couponId, 'Coupon'));
  if (coupon === null) {
    throw notFoundError('Coupon');
  }
  return coupon;
}

/** Loads a coupon by its code, or 404s (unknown codes are not probed further). */
async function loadCouponByCodeOrThrow(code: string) {
  const coupon = await findCouponByCode(code);
  if (coupon === null) {
    throw notFoundError('Coupon');
  }
  return coupon;
}

/**
 * The shared usability check for validate + apply: inactive, expired
 * and exhausted codes are rejected with a clear 400 each.
 */
function assertCouponUsable(coupon: {
  active: boolean;
  expiresAt: Date;
  usageLimit: number | null;
  usedCount: number;
}): void {
  if (!coupon.active) {
    throw badRequestError('This coupon is inactive');
  }
  if (coupon.expiresAt.getTime() <= Date.now()) {
    throw badRequestError('This coupon has expired');
  }
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
    throw badRequestError('This coupon has reached its usage limit');
  }
}

/**
 * Computes the discount for a usable coupon. A fixed discount larger
 * than the price never makes the price negative — the discounted price
 * floors at 0 and the discount is capped at the price itself.
 */
function computeDiscount(
  coupon: { type: 'percentage' | 'fixed'; value: number },
  price: number,
): { discountAmount: number; discountedPrice: number } {
  const rawDiscount =
    coupon.type === 'percentage' ? (price * coupon.value) / 100 : coupon.value;
  const discountAmount = roundToCents(Math.min(rawDiscount, price));
  return { discountAmount, discountedPrice: roundToCents(price - discountAmount) };
}

/** POST /api/v1/admin/coupons — admin only. */
export async function createCoupon(
  adminId: string,
  input: CreateCouponInput,
): Promise<CouponView> {
  try {
    const coupon = await createCouponRecord({
      code: input.code.trim().toUpperCase(),
      type: input.type,
      value: input.value,
      expiresAt: input.expiresAt,
      usageLimit: input.usageLimit,
      active: input.active,
      createdBy: new mongoose.Types.ObjectId(adminId),
    });
    return toCouponView(coupon);
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw conflictError('A coupon with this code already exists');
    }
    throw error;
  }
}

/** GET /api/v1/admin/coupons — admin only, newest first. */
export async function listCouponsAdmin(query: CouponListQuery): Promise<CouponListView> {
  const pagination = buildPaginationParams(query.page, query.limit);
  const [coupons, totalItems] = await Promise.all([
    listCoupons(pagination.skip, pagination.limit),
    countCoupons(),
  ]);
  return {
    coupons: coupons.map((coupon) => toCouponView(coupon)),
    pagination: buildPaginationMeta(totalItems, pagination),
  };
}

/** GET /api/v1/admin/coupons/:couponId — admin only. */
export async function getCoupon(couponId: string): Promise<CouponView> {
  const coupon = await loadCouponOrThrow(couponId);
  return toCouponView(coupon);
}

/** PATCH /api/v1/admin/coupons/:couponId — admin only. */
export async function updateCoupon(
  couponId: string,
  input: UpdateCouponInput,
): Promise<CouponView> {
  const coupon = await loadCouponOrThrow(couponId);
  if (input.type !== undefined) {
    coupon.type = input.type;
  }
  if (input.value !== undefined) {
    coupon.value = input.value;
  }
  if (input.expiresAt !== undefined) {
    coupon.expiresAt = input.expiresAt;
  }
  if (input.usageLimit !== undefined) {
    coupon.usageLimit = input.usageLimit;
  }
  if (input.active !== undefined) {
    coupon.active = input.active;
  }
  if (coupon.type === 'percentage' && (coupon.value < 1 || coupon.value > 100)) {
    throw badRequestError('Percentage coupons must be between 1 and 100');
  }
  await saveCoupon(coupon);
  return toCouponView(coupon);
}

/** DELETE /api/v1/admin/coupons/:couponId — admin only. */
export async function deleteCoupon(couponId: string): Promise<void> {
  await loadCouponOrThrow(couponId);
  await deleteCouponById(couponId);
}

/**
 * POST /api/v1/coupons/validate — any authenticated user. Checks a code
 * against a price and returns the discounted price. Preview only: the
 * usage count is NOT incremented here.
 */
export async function validateCoupon(
  input: ValidateCouponInput,
): Promise<CouponValidationView> {
  const coupon = await loadCouponByCodeOrThrow(input.code);
  assertCouponUsable(coupon);
  const { discountAmount, discountedPrice } = computeDiscount(coupon, input.price);
  return {
    code: coupon.code,
    type: coupon.type,
    value: coupon.value,
    originalPrice: input.price,
    discountAmount,
    discountedPrice,
  };
}

/**
 * POST /api/v1/coupons/apply — any authenticated user. Validates the
 * code and, on success, increments the usage count exactly once. The
 * increment is re-checked against the limit at save time so a race at
 * the last use cannot overspend the coupon.
 */
export async function applyCoupon(
  input: ValidateCouponInput,
): Promise<CouponValidationView> {
  const coupon = await loadCouponByCodeOrThrow(input.code);
  assertCouponUsable(coupon);
  const { discountAmount, discountedPrice } = computeDiscount(coupon, input.price);
  coupon.usedCount += 1;
  if (coupon.usageLimit !== null && coupon.usedCount > coupon.usageLimit) {
    throw badRequestError('This coupon has reached its usage limit');
  }
  await saveCoupon(coupon);
  return {
    code: coupon.code,
    type: coupon.type,
    value: coupon.value,
    originalPrice: input.price,
    discountAmount,
    discountedPrice,
  };
}
