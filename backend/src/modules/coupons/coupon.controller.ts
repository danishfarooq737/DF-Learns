import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { requireAuthenticatedUserId } from '../../utils/requestUser';
import {
  applyCoupon as applyCouponService,
  createCoupon as createCouponService,
  deleteCoupon as deleteCouponService,
  getCoupon as getCouponService,
  listCouponsAdmin as listCouponsService,
  updateCoupon as updateCouponService,
  validateCoupon as validateCouponService,
} from './coupon.service';
import type {
  CouponIdParams,
  CouponListQuery,
  CreateCouponInput,
  UpdateCouponInput,
  ValidateCouponInput,
} from './coupon.validators';

/** POST /api/v1/admin/coupons — admin only. */
export async function createCoupon(request: Request, response: Response): Promise<void> {
  const adminId = requireAuthenticatedUserId(request);
  const input = request.body as CreateCouponInput;
  const coupon = await createCouponService(adminId, input);
  sendSuccess(response, 201, { coupon }, 'Coupon created');
}

/** GET /api/v1/admin/coupons — admin only. */
export async function listCoupons(request: Request, response: Response): Promise<void> {
  const query = request.validatedQuery as CouponListQuery;
  const result = await listCouponsService(query);
  sendSuccess(response, 200, result, 'Coupons retrieved');
}

/** GET /api/v1/admin/coupons/:couponId — admin only. */
export async function getCoupon(request: Request, response: Response): Promise<void> {
  const { couponId } = request.validatedParams as CouponIdParams;
  const coupon = await getCouponService(couponId);
  sendSuccess(response, 200, { coupon }, 'Coupon retrieved');
}

/** PATCH /api/v1/admin/coupons/:couponId — admin only. */
export async function updateCoupon(request: Request, response: Response): Promise<void> {
  const { couponId } = request.validatedParams as CouponIdParams;
  const input = request.body as UpdateCouponInput;
  const coupon = await updateCouponService(couponId, input);
  sendSuccess(response, 200, { coupon }, 'Coupon updated');
}

/** DELETE /api/v1/admin/coupons/:couponId — admin only. */
export async function deleteCoupon(request: Request, response: Response): Promise<void> {
  const { couponId } = request.validatedParams as CouponIdParams;
  await deleteCouponService(couponId);
  sendSuccess(response, 200, {}, 'Coupon deleted');
}

/** POST /api/v1/coupons/validate — preview only, does not consume a use. */
export async function validateCoupon(request: Request, response: Response): Promise<void> {
  const input = request.body as ValidateCouponInput;
  const result = await validateCouponService(input);
  sendSuccess(response, 200, result, 'Coupon is valid');
}

/** POST /api/v1/coupons/apply — validates and consumes one use. */
export async function applyCoupon(request: Request, response: Response): Promise<void> {
  const input = request.body as ValidateCouponInput;
  const result = await applyCouponService(input);
  sendSuccess(response, 200, result, 'Coupon applied');
}
