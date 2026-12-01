import { apiRequest } from '@/lib/api-client';
import type {
  Bundle,
  BundleEnrollmentResponse,
  BundleListResponse,
} from '@/types/api';

export interface CreateBundleInput {
  name: string;
  description: string;
  courses: string[];
  price: number;
}

export interface UpdateBundleInput {
  name?: string;
  description?: string;
  courses?: string[];
  price?: number;
}

/** GET /api/v1/bundles — every bundle, newest first. */
export async function listBundles(): Promise<BundleListResponse> {
  return apiRequest<BundleListResponse>('/bundles');
}

/** GET /api/v1/bundles/:bundleId — one bundle with its courses. */
export async function getBundle(bundleId: string): Promise<{ bundle: Bundle }> {
  return apiRequest<{ bundle: Bundle }>(`/bundles/${bundleId}`);
}

/** POST /api/v1/bundles/:bundleId/enroll — enrolls in every course in the bundle. */
export async function enrollInBundle(bundleId: string): Promise<BundleEnrollmentResponse> {
  return apiRequest<BundleEnrollmentResponse>(`/bundles/${bundleId}/enroll`, {
    method: 'POST',
  });
}

/** GET /api/v1/bundles/my — the student's own bundles. */
export async function listMyBundles(): Promise<BundleListResponse> {
  return apiRequest<BundleListResponse>('/bundles/my');
}

/** POST /api/v1/admin/bundles — admin only. */
export async function createBundle(input: CreateBundleInput): Promise<{ bundle: Bundle }> {
  return apiRequest<{ bundle: Bundle }>('/admin/bundles', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** GET /api/v1/admin/bundles — admin only. */
export async function listAdminBundles(): Promise<BundleListResponse> {
  return apiRequest<BundleListResponse>('/admin/bundles');
}

/** PATCH /api/v1/admin/bundles/:bundleId — admin only. */
export async function updateBundle(
  bundleId: string,
  input: UpdateBundleInput,
): Promise<{ bundle: Bundle }> {
  return apiRequest<{ bundle: Bundle }>(`/admin/bundles/${bundleId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/** DELETE /api/v1/admin/bundles/:bundleId — admin only. */
export async function deleteBundle(bundleId: string): Promise<unknown> {
  return apiRequest(`/admin/bundles/${bundleId}`, { method: 'DELETE' });
}
