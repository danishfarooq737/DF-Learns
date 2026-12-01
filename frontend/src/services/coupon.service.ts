import { apiRequest } from '@/lib/api-client';
import type { Coupon, CouponListResponse, CouponValidation } from '@/types/api';

export interface CreateCouponInput {
  code: string;
  type: 'percentage' | 'fixed';
  value: number;
  expiresAt: string;
  usageLimit: number | null;
  active: boolean;
}

export interface UpdateCouponInput {
  type?: 'percentage' | 'fixed';
  value?: number;
  expiresAt?: string;
  usageLimit?: number | null;
  active?: boolean;
}

/** POST /api/v1/coupons/validate — preview only, does not consume a use. */
export async function validateCoupon(code: string, price: number): Promise<CouponValidation> {
  return apiRequest<CouponValidation>('/coupons/validate', {
    method: 'POST',
    body: JSON.stringify({ code, price }),
  });
}

/** POST /api/v1/coupons/apply — validates and consumes one use. */
export async function applyCoupon(code: string, price: number): Promise<CouponValidation> {
  return apiRequest<CouponValidation>('/coupons/apply', {
    method: 'POST',
    body: JSON.stringify({ code, price }),
  });
}

/** POST /api/v1/admin/coupons — admin only. */
export async function createCoupon(input: CreateCouponInput): Promise<{ coupon: Coupon }> {
  return apiRequest<{ coupon: Coupon }>('/admin/coupons', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** GET /api/v1/admin/coupons — admin only. */
export async function listAdminCoupons(): Promise<CouponListResponse> {
  return apiRequest<CouponListResponse>('/admin/coupons');
}

/** PATCH /api/v1/admin/coupons/:couponId — admin only. */
export async function updateCoupon(
  couponId: string,
  input: UpdateCouponInput,
): Promise<{ coupon: Coupon }> {
  return apiRequest<{ coupon: Coupon }>(`/admin/coupons/${couponId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/** DELETE /api/v1/admin/coupons/:couponId — admin only. */
export async function deleteCoupon(couponId: string): Promise<unknown> {
  return apiRequest(`/admin/coupons/${couponId}`, { method: 'DELETE' });
}
