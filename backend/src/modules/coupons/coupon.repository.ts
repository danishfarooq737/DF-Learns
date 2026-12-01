import mongoose from 'mongoose';
import {
  CouponModel,
  type CouponDocument,
} from './coupon.model';

export async function createCoupon(attributes: {
  code: string;
  type: 'percentage' | 'fixed';
  value: number;
  expiresAt: Date;
  usageLimit: number | null;
  active: boolean;
  createdBy: mongoose.Types.ObjectId;
}): Promise<CouponDocument> {
  const coupon = new CouponModel(attributes);
  await coupon.save();
  return coupon;
}

/** Case-insensitive lookup: codes are stored upper-cased. */
export async function findCouponByCode(code: string): Promise<CouponDocument | null> {
  return CouponModel.findOne({ code: code.trim().toUpperCase() }).exec();
}

export async function findCouponById(couponId: string): Promise<CouponDocument | null> {
  return CouponModel.findById(couponId).exec();
}

/** All coupons, newest first. */
export async function listCoupons(skip: number, limit: number): Promise<CouponDocument[]> {
  return CouponModel.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit).exec();
}

export async function countCoupons(): Promise<number> {
  return CouponModel.countDocuments({}).exec();
}

/** Persists changes made to a loaded coupon document. */
export async function saveCoupon(coupon: CouponDocument): Promise<CouponDocument> {
  await coupon.save();
  return coupon;
}

export async function deleteCouponById(couponId: string): Promise<void> {
  await CouponModel.deleteOne({ _id: new mongoose.Types.ObjectId(couponId) }).exec();
}
