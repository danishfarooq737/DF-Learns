import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import { type MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { errorHandler } from '../middleware/errorHandler';
import { adminCouponRoutes, couponRoutes } from '../modules/coupons/coupon.routes';
import { CouponModel } from '../modules/coupons/coupon.model';
import { startStandaloneTestMongo, stopTestMongo } from './testMongo';
import { bearer, loginAs } from './helpers';

/**
 * Coupon integration tests. The routes are not yet mounted in app.ts
 * (the coordinator mounts them at integration), so the tests mount the
 * coupon routers on a minimal app sharing the same database and auth
 * as the real app.
 */

const mainApp = createApp();

function buildCouponTestApp(): Express {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/v1/coupons', couponRoutes);
  app.use('/api/v1/admin/coupons', adminCouponRoutes);
  app.use(errorHandler);
  return app;
}

const testApp = buildCouponTestApp();

let mongoServer: MongoMemoryServer;
let adminToken = '';
let studentToken = '';
let percentCouponId = '';
let fixedCouponId = '';

const futureDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

beforeAll(async () => {
  mongoServer = await startStandaloneTestMongo();
  await CouponModel.ensureIndexes();
  const admin = await loginAs(mainApp, 'admin');
  const student = await loginAs(mainApp, 'student');
  adminToken = admin.token;
  studentToken = student.token;
}, 300_000);

afterAll(async () => {
  await stopTestMongo(mongoServer);
});

describe('admin coupon CRUD', () => {
  it('creates percentage and fixed coupons', async () => {
    const percent = await request(testApp)
      .post('/api/v1/admin/coupons')
      .set(bearer(adminToken))
      .send({
        code: 'SAVE20',
        type: 'percentage',
        value: 20,
        expiresAt: futureDate,
        usageLimit: 5,
        active: true,
      });
    expect(percent.status).toBe(201);
    percentCouponId = percent.body.data.coupon.id as string;
    expect(percent.body.data.coupon.code).toBe('SAVE20');
    expect(percent.body.data.coupon.remainingUses).toBe(5);

    const fixed = await request(testApp)
      .post('/api/v1/admin/coupons')
      .set(bearer(adminToken))
      .send({ code: 'FLAT10', type: 'fixed', value: 10, expiresAt: futureDate });
    expect(fixed.status).toBe(201);
    fixedCouponId = fixed.body.data.coupon.id as string;
    expect(fixed.body.data.coupon.usageLimit).toBeNull();
    expect(fixed.body.data.coupon.remainingUses).toBeNull();
  });

  it('rejects a duplicate code and an out-of-range percentage', async () => {
    const duplicate = await request(testApp)
      .post('/api/v1/admin/coupons')
      .set(bearer(adminToken))
      .send({ code: 'save20', type: 'percentage', value: 10, expiresAt: futureDate });
    expect(duplicate.status).toBe(409);

    const tooBig = await request(testApp)
      .post('/api/v1/admin/coupons')
      .set(bearer(adminToken))
      .send({ code: 'SAVE150', type: 'percentage', value: 150, expiresAt: futureDate });
    expect(tooBig.status).toBe(400);
  });

  it('forbids students from creating coupons', async () => {
    const response = await request(testApp)
      .post('/api/v1/admin/coupons')
      .set(bearer(studentToken))
      .send({ code: 'NOPE10', type: 'fixed', value: 10, expiresAt: futureDate });
    expect(response.status).toBe(403);
  });

  it('deactivates a coupon through update', async () => {
    const updated = await request(testApp)
      .patch(`/api/v1/admin/coupons/${fixedCouponId}`)
      .set(bearer(adminToken))
      .send({ active: false });
    expect(updated.status).toBe(200);
    expect(updated.body.data.coupon.active).toBe(false);
  });
});

describe('coupon validation', () => {
  it('validates a percentage coupon and does not consume a use', async () => {
    const response = await request(testApp)
      .post('/api/v1/coupons/validate')
      .set(bearer(studentToken))
      .send({ code: 'save20', price: 100 });
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      code: 'SAVE20',
      originalPrice: 100,
      discountAmount: 20,
      discountedPrice: 80,
    });
    const coupon = await CouponModel.findById(percentCouponId).exec();
    expect(coupon?.usedCount).toBe(0);
  });

  it('caps a fixed discount at the price itself', async () => {
    const reactivated = await request(testApp)
      .patch(`/api/v1/admin/coupons/${fixedCouponId}`)
      .set(bearer(adminToken))
      .send({ active: true });
    expect(reactivated.status).toBe(200);
    const response = await request(testApp)
      .post('/api/v1/coupons/validate')
      .set(bearer(studentToken))
      .send({ code: 'FLAT10', price: 6 });
    expect(response.status).toBe(200);
    expect(response.body.data.discountAmount).toBe(6);
    expect(response.body.data.discountedPrice).toBe(0);
  });

  it('rejects expired, inactive and unknown codes with clear errors', async () => {
    const expired = await request(testApp)
      .post('/api/v1/admin/coupons')
      .set(bearer(adminToken))
      .send({ code: 'OLDDEAL', type: 'fixed', value: 5, expiresAt: pastDate });
    expect(expired.status).toBe(201);
    const expiredCheck = await request(testApp)
      .post('/api/v1/coupons/validate')
      .set(bearer(studentToken))
      .send({ code: 'OLDDEAL', price: 50 });
    expect(expiredCheck.status).toBe(400);
    expect(expiredCheck.body.error.message).toMatch(/expired/i);

    const inactive = await request(testApp)
      .patch(`/api/v1/admin/coupons/${fixedCouponId}`)
      .set(bearer(adminToken))
      .send({ active: false });
    expect(inactive.status).toBe(200);
    const inactiveCheck = await request(testApp)
      .post('/api/v1/coupons/validate')
      .set(bearer(studentToken))
      .send({ code: 'FLAT10', price: 50 });
    expect(inactiveCheck.status).toBe(400);
    expect(inactiveCheck.body.error.message).toMatch(/inactive/i);

    const unknown = await request(testApp)
      .post('/api/v1/coupons/validate')
      .set(bearer(studentToken))
      .send({ code: 'NOTREAL', price: 50 });
    expect(unknown.status).toBe(404);
  });
});

describe('coupon application', () => {
  it('increments usedCount on apply and rejects the coupon once exhausted', async () => {
    const created = await request(testApp)
      .post('/api/v1/admin/coupons')
      .set(bearer(adminToken))
      .send({
        code: 'ONCEONLY',
        type: 'percentage',
        value: 50,
        expiresAt: futureDate,
        usageLimit: 1,
      });
    expect(created.status).toBe(201);

    const applied = await request(testApp)
      .post('/api/v1/coupons/apply')
      .set(bearer(studentToken))
      .send({ code: 'ONCEONLY', price: 40 });
    expect(applied.status).toBe(200);
    expect(applied.body.data.discountedPrice).toBe(20);
    const coupon = await CouponModel.findOne({ code: 'ONCEONLY' }).exec();
    expect(coupon?.usedCount).toBe(1);
    const refreshed = await request(testApp)
      .get(`/api/v1/admin/coupons/${coupon?.id as string}`)
      .set(bearer(adminToken));
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.coupon.remainingUses).toBe(0);

    const exhausted = await request(testApp)
      .post('/api/v1/coupons/apply')
      .set(bearer(studentToken))
      .send({ code: 'ONCEONLY', price: 40 });
    expect(exhausted.status).toBe(400);
    expect(exhausted.body.error.message).toMatch(/usage limit/i);
  });
});
