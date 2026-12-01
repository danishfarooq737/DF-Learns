import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  applyCoupon,
  createCoupon,
  deleteCoupon,
  getCoupon,
  listCoupons,
  updateCoupon,
  validateCoupon,
} from './coupon.controller';
import {
  couponIdParamSchema,
  couponListQuerySchema,
  createCouponSchema,
  updateCouponSchema,
  validateCouponSchema,
} from './coupon.validators';

/**
 * Student coupon routes, mounted under /api/v1/coupons. Validate is a
 * preview (no use consumed); apply validates and consumes one use.
 */
export const couponRoutes = Router();

couponRoutes.post(
  '/validate',
  asyncHandler(authenticate),
  validateBody(validateCouponSchema),
  asyncHandler(validateCoupon),
);

couponRoutes.post(
  '/apply',
  asyncHandler(authenticate),
  validateBody(validateCouponSchema),
  asyncHandler(applyCoupon),
);

/** Admin coupon routes, mounted under /api/v1/admin/coupons. */
export const adminCouponRoutes = Router();

adminCouponRoutes.post(
  '/',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateBody(createCouponSchema),
  asyncHandler(createCoupon),
);

adminCouponRoutes.get(
  '/',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateQuery(couponListQuerySchema),
  asyncHandler(listCoupons),
);

adminCouponRoutes.get(
  '/:couponId',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateParams(couponIdParamSchema),
  asyncHandler(getCoupon),
);

adminCouponRoutes.patch(
  '/:couponId',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateParams(couponIdParamSchema),
  validateBody(updateCouponSchema),
  asyncHandler(updateCoupon),
);

adminCouponRoutes.delete(
  '/:couponId',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateParams(couponIdParamSchema),
  asyncHandler(deleteCoupon),
);
