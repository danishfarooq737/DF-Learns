import { z } from 'zod';
import { isObjectId } from '../../utils/ids';
import { COUPON_TYPES } from './coupon.model';

/**
 * Zod schemas for coupon endpoints. Validation runs in middleware
 * before any business logic, so services only ever receive valid data.
 */

const objectIdSchema = z
  .string()
  .refine((value) => isObjectId(value), 'Must be a valid id');

const couponFields = {
  code: z
    .string()
    .trim()
    .min(3, 'Code must be at least 3 characters')
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/, 'Code may only contain letters, numbers, dashes and underscores'),
  type: z.enum(COUPON_TYPES),
  value: z.number().min(0, 'Value cannot be negative'),
  expiresAt: z.coerce.date(),
  usageLimit: z.number().int().min(1, 'Usage limit must be at least 1').nullable().default(null),
  active: z.boolean().default(true),
};

export const createCouponSchema = z
  .object(couponFields)
  .strict()
  .refine(
    (values) =>
      values.type === 'fixed' ? values.value > 0 : values.value >= 1 && values.value <= 100,
    'Percentage coupons must be between 1 and 100; fixed coupons must be greater than 0',
  );

export const updateCouponSchema = z
  .object({
    type: couponFields.type.optional(),
    value: couponFields.value.optional(),
    expiresAt: couponFields.expiresAt.optional(),
    usageLimit: couponFields.usageLimit.optional(),
    active: couponFields.active.optional(),
  })
  .strict()
  .refine((values) => Object.keys(values).length > 0, 'Provide at least one field to update')
  .refine(
    (values) =>
      values.value === undefined ||
      values.type !== 'percentage' ||
      (values.value >= 1 && values.value <= 100),
    'Percentage coupons must be between 1 and 100',
  );

export const couponListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const couponIdParamSchema = z.object({
  couponId: objectIdSchema,
});

/** Validating / applying a code against a price. */
export const validateCouponSchema = z
  .object({
    code: z.string().trim().min(3, 'Code must be at least 3 characters').max(30),
    price: z.number().min(0, 'Price cannot be negative').max(100000),
  })
  .strict();

export type CreateCouponInput = z.infer<typeof createCouponSchema>;
export type UpdateCouponInput = z.infer<typeof updateCouponSchema>;
export type CouponListQuery = z.infer<typeof couponListQuerySchema>;
export type CouponIdParams = z.infer<typeof couponIdParamSchema>;
export type ValidateCouponInput = z.infer<typeof validateCouponSchema>;
