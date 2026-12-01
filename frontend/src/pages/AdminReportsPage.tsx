import { useState, type ReactElement } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import {
  buildReportFileName,
  downloadReport,
  triggerCsvDownload,
  type ReportType,
} from '@/services/report.service';

/** One downloadable report row. */
function ReportRow({
  reportType,
  title,
  description,
  onDownload,
  isDownloading,
}: {
  reportType: ReportType;
  title: string;
  description: string;
  onDownload: (reportType: ReportType) => void;
  isDownloading: boolean;
}): ReactElement {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 shadow-sm">
      <div>
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Button
        variant="outline"
        size="sm"
        disabled={isDownloading}
        onClick={() => onDownload(reportType)}
      >
        <Download className="mr-2 size-4" aria-hidden="true" />
        {isDownloading ? 'Downloading…' : 'Download CSV'}
      </Button>
    </li>
  );
}

/**
 * Admin report exports: users, enrollments and courses as CSV files.
 * The CSV is generated on the server from live data and downloaded as
 * an attachment with a dated filename.
 */
export function AdminReportsPage(): ReactElement {
  const [downloadingType, setDownloadingType] = useState<ReportType | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const downloadMutation = useMutation({
    mutationFn: async (reportType: ReportType) => {
      setDownloadingType(reportType);
      const blob = await downloadReport(reportType);
      triggerCsvDownload(blob, buildReportFileName(reportType));
    },
    onSuccess: () => {
      setDownloadingType(null);
      setActionError(null);
    },
    onError: (error: unknown) => {
      setDownloadingType(null);
      setActionError(error instanceof ApiError ? error.message : 'Could not download the report');
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Export reports</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Download live platform data as CSV files — open them in any spreadsheet app.
        </p>
      </div>

      {actionError !== null ? (
        <p role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm">
          {actionError}
        </p>
      ) : null}

      <ul className="space-y-3">
        <ReportRow
          reportType="users"
          title="Users"
          description="id, name, email, role, createdAt — every account on the platform."
          onDownload={(reportType) => downloadMutation.mutate(reportType)}
          isDownloading={downloadingType === 'users'}
        />
        <ReportRow
          reportType="enrollments"
          title="Enrollments"
          description="Student, course, status, progress percentage and dates for every enrollment."
          onDownload={(reportType) => downloadMutation.mutate(reportType)}
          isDownloading={downloadingType === 'enrollments'}
        />
        <ReportRow
          reportType="courses"
          title="Courses"
          description="Title, instructor, enrollment count and status for every course."
          onDownload={(reportType) => downloadMutation.mutate(reportType)}
          isDownloading={downloadingType === 'courses'}
        />
      </ul>
    </div>
  );
}
