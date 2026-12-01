import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { requireAuthenticatedUserId } from '../../utils/requestUser';
import {
  createBundle as createBundleService,
  deleteBundle as deleteBundleService,
  enrollInBundle as enrollInBundleService,
  getBundle as getBundleService,
  listBundles as listBundlesService,
  listMyBundles as listMyBundlesService,
  updateBundle as updateBundleService,
} from './bundle.service';
import type {
  BundleIdParams,
  BundleListQuery,
  CreateBundleInput,
  UpdateBundleInput,
} from './bundle.validators';

/** POST /api/v1/admin/bundles — admin only. */
export async function createBundle(request: Request, response: Response): Promise<void> {
  const adminId = requireAuthenticatedUserId(request);
  const input = request.body as CreateBundleInput;
  const bundle = await createBundleService(adminId, input);
  sendSuccess(response, 201, { bundle }, 'Bundle created');
}

/** GET /api/v1/bundles and GET /api/v1/admin/bundles — paginated list. */
export async function listBundles(request: Request, response: Response): Promise<void> {
  const query = request.validatedQuery as BundleListQuery;
  const result = await listBundlesService(query);
  sendSuccess(response, 200, result, 'Bundles retrieved');
}

/** GET /api/v1/bundles/:bundleId — any authenticated user. */
export async function getBundle(request: Request, response: Response): Promise<void> {
  const { bundleId } = request.validatedParams as BundleIdParams;
  const bundle = await getBundleService(bundleId);
  sendSuccess(response, 200, { bundle }, 'Bundle retrieved');
}

/** PATCH /api/v1/admin/bundles/:bundleId — admin only. */
export async function updateBundle(request: Request, response: Response): Promise<void> {
  const { bundleId } = request.validatedParams as BundleIdParams;
  const input = request.body as UpdateBundleInput;
  const bundle = await updateBundleService(bundleId, input);
  sendSuccess(response, 200, { bundle }, 'Bundle updated');
}

/** DELETE /api/v1/admin/bundles/:bundleId — admin only. */
export async function deleteBundle(request: Request, response: Response): Promise<void> {
  const { bundleId } = request.validatedParams as BundleIdParams;
  await deleteBundleService(bundleId);
  sendSuccess(response, 200, {}, 'Bundle deleted');
}

/** POST /api/v1/bundles/:bundleId/enroll — students only. */
export async function enrollInBundle(request: Request, response: Response): Promise<void> {
  const studentId = requireAuthenticatedUserId(request);
  const { bundleId } = request.validatedParams as BundleIdParams;
  const result = await enrollInBundleService(studentId, bundleId);
  sendSuccess(response, 201, result, 'Enrolled in bundle');
}

/** GET /api/v1/bundles/my — the student's own bundles. */
export async function listMyBundles(request: Request, response: Response): Promise<void> {
  const studentId = requireAuthenticatedUserId(request);
  const query = request.validatedQuery as BundleListQuery;
  const result = await listMyBundlesService(studentId, query);
  sendSuccess(response, 200, result, 'My bundles retrieved');
}
