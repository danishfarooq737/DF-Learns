import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { requireAuthenticatedUserId } from '../../utils/requestUser';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import {
  downloadCertificate as downloadCertificateService,
  getCertificate as getCertificateService,
  listMyCertificates as listMyCertificatesService,
  verifyCertificate as verifyCertificateService,
  type CertificateViewer,
} from './certificate.service';
import type { CertificateIdParams, CertificateListQuery } from './certificate.validators';

/** The viewer for ownership checks: the authenticated user, or anonymous. */
function viewerFrom(request: Request): CertificateViewer {
  const user = request.user as AuthenticatedUser | undefined;
  return user === undefined ? undefined : { id: user.id, role: user.role };
}

/** GET /api/v1/certificates/my — the caller's own certificates, newest first. */
export async function listMyCertificates(
  request: Request,
  response: Response,
): Promise<void> {
  const studentId = requireAuthenticatedUserId(request);
  const query = request.validatedQuery as CertificateListQuery;
  const result = await listMyCertificatesService(studentId, query);
  sendSuccess(response, 200, result, 'Certificates retrieved');
}

/** GET /api/v1/certificates/:certificateId — the owner's (or an admin's) view. */
export async function getCertificate(request: Request, response: Response): Promise<void> {
  const { certificateId } = request.validatedParams as CertificateIdParams;
  const result = await getCertificateService(certificateId, viewerFrom(request));
  sendSuccess(response, 200, { certificate: result }, 'Certificate retrieved');
}

/**
 * GET /api/v1/certificates/:certificateId/download — streams the PDF.
 * The response is a raw PDF, not the canonical JSON envelope.
 */
export async function downloadCertificate(
  request: Request,
  response: Response,
): Promise<void> {
  const { certificateId } = request.validatedParams as CertificateIdParams;
  const result = await downloadCertificateService(certificateId, viewerFrom(request));
  response.setHeader('Content-Type', 'application/pdf');
  response.setHeader(
    'Content-Disposition',
    `attachment; filename="${result.fileName}"`,
  );
  response.setHeader('Content-Length', String(result.buffer.length));
  response.status(200).send(result.buffer);
}

/** GET /api/v1/certificates/verify/:certificateId — PUBLIC, no auth. */
export async function verifyCertificate(
  request: Request,
  response: Response,
): Promise<void> {
  const { certificateId } = request.validatedParams as CertificateIdParams;
  const result = await verifyCertificateService(certificateId);
  sendSuccess(response, 200, { verification: result }, 'Certificate verified');
}
