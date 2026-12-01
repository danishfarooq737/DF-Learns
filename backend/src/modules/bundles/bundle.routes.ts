import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  createBundle,
  deleteBundle,
  enrollInBundle,
  getBundle,
  listBundles,
  listMyBundles,
  updateBundle,
} from './bundle.controller';
import {
  bundleIdParamSchema,
  bundleListQuerySchema,
  createBundleSchema,
  updateBundleSchema,
} from './bundle.validators';

/**
 * Student + public bundle routes, mounted under /api/v1/bundles.
 * `/my` is registered before `/:bundleId`, or Express would treat
 * "my" as a bundle id.
 */
export const bundleRoutes = Router();

bundleRoutes.get(
  '/my',
  asyncHandler(authenticate),
  requireRole('student'),
  validateQuery(bundleListQuerySchema),
  asyncHandler(listMyBundles),
);

bundleRoutes.get(
  '/',
  asyncHandler(authenticate),
  validateQuery(bundleListQuerySchema),
  asyncHandler(listBundles),
);

bundleRoutes.get(
  '/:bundleId',
  asyncHandler(authenticate),
  validateParams(bundleIdParamSchema),
  asyncHandler(getBundle),
);

bundleRoutes.post(
  '/:bundleId/enroll',
  asyncHandler(authenticate),
  requireRole('student'),
  validateParams(bundleIdParamSchema),
  asyncHandler(enrollInBundle),
);

/** Admin bundle routes, mounted under /api/v1/admin/bundles. */
export const adminBundleRoutes = Router();

adminBundleRoutes.post(
  '/',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateBody(createBundleSchema),
  asyncHandler(createBundle),
);

adminBundleRoutes.get(
  '/',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateQuery(bundleListQuerySchema),
  asyncHandler(listBundles),
);

adminBundleRoutes.get(
  '/:bundleId',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateParams(bundleIdParamSchema),
  asyncHandler(getBundle),
);

adminBundleRoutes.patch(
  '/:bundleId',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateParams(bundleIdParamSchema),
  validateBody(updateBundleSchema),
  asyncHandler(updateBundle),
);

adminBundleRoutes.delete(
  '/:bundleId',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateParams(bundleIdParamSchema),
  asyncHandler(deleteBundle),
);
