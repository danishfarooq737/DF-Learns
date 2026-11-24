import { apiDownload, apiRequest } from '@/lib/api-client';
import type {
  Certificate,
  CertificateListResponse,
  CertificateVerification,
} from '@/types/api';

/** GET /api/v1/certificates/my — the student's own certificates, newest first. */
export async function listMyCertificates(): Promise<CertificateListResponse> {
  return apiRequest<CertificateListResponse>('/certificates/my');
}

/** GET /api/v1/certificates/:certificateId — the owner's (or an admin's) view. */
export async function getCertificate(
  certificateId: string,
): Promise<{ certificate: Certificate }> {
  return apiRequest<{ certificate: Certificate }>(`/certificates/${certificateId}`);
}

/** GET /api/v1/certificates/:certificateId/download — the PDF bytes. */
export async function downloadCertificatePdf(
  certificateId: string,
): Promise<{ blob: Blob; fileName: string }> {
  const blob = await apiDownload(`/certificates/${certificateId}/download`);
  return { blob, fileName: `${certificateId}.pdf` };
}

/** GET /api/v1/certificates/verify/:certificateId — PUBLIC, no sign-in needed. */
export async function verifyCertificate(
  certificateId: string,
): Promise<{ verification: CertificateVerification }> {
  return apiRequest<{ verification: CertificateVerification }>(
    `/certificates/verify/${certificateId}`,
  );
}
