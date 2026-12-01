import type { Request, Response } from 'express';
import { buildReportCsv, buildReportFileName, type ReportType } from './report.service';

/** Downloads one CSV report as an attachment with a dated filename. */
function downloadReport(reportType: ReportType) {
  return async (_request: Request, response: Response): Promise<void> => {
    const csv = await buildReportCsv(reportType);
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${buildReportFileName(reportType)}"`,
    );
    response.setHeader('Content-Length', String(Buffer.byteLength(csv, 'utf8')));
    response.status(200).send(csv);
  };
}

/** GET /api/v1/admin/reports/users — admin only. */
export const downloadUsersReport = downloadReport('users');

/** GET /api/v1/admin/reports/enrollments — admin only. */
export const downloadEnrollmentsReport = downloadReport('enrollments');

/** GET /api/v1/admin/reports/courses — admin only. */
export const downloadCoursesReport = downloadReport('courses');
