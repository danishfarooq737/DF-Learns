import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { validateParams, validateQuery } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  downloadCertificate,
  getCertificate,
  listMyCertificates,
  verifyCertificate,
} from './certificate.controller';
import {
  certificateIdParamSchema,
  certificateListQuerySchema,
} from './certificate.validators';

/**
 * Certificate routes, mounted under /api/v1/certificates. The verify
 * route is PUBLIC (no auth) — it must be registered before the
 * `/:certificateId` route, or Express would treat "verify" as an id.
 * Every other route is authenticated; the service scopes access to the
 * certificate owner or an admin.
 */
export const certificateRoutes = Router();

certificateRoutes.get(
  '/verify/:certificateId',
  validateParams(certificateIdParamSchema),
  asyncHandler(verifyCertificate),
);

certificateRoutes.get(
  '/my',
  asyncHandler(authenticate),
  validateQuery(certificateListQuerySchema),
  asyncHandler(listMyCertificates),
);

certificateRoutes.get(
  '/:certificateId/download',
  validateParams(certificateIdParamSchema),
  asyncHandler(authenticate),
  asyncHandler(downloadCertificate),
);

certificateRoutes.get(
  '/:certificateId',
  validateParams(certificateIdParamSchema),
  asyncHandler(authenticate),
  asyncHandler(getCertificate),
);
