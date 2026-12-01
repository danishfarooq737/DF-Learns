import { apiDownload } from '@/lib/api-client';

export type ReportType = 'users' | 'enrollments' | 'courses';

/** Dated filename matching the backend's Content-Disposition value. */
export function buildReportFileName(reportType: ReportType): string {
  const today = new Date().toISOString().slice(0, 10);
  return `df-learn-${reportType}-${today}.csv`;
}

/** GET /api/v1/admin/reports/:type — downloads the CSV as a blob (admin only). */
export async function downloadReport(reportType: ReportType): Promise<Blob> {
  return apiDownload(`/admin/reports/${reportType}`);
}

/**
 * Downloads a report CSV and triggers a browser save. Kept separate
 * from downloadReport so tests can assert the blob without a DOM anchor.
 */
export function triggerCsvDownload(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(objectUrl);
}
