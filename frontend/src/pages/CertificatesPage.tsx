import { Award, Copy, Check, Download } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/auth-context';
import { downloadCertificatePdf, listMyCertificates } from '@/services/certificate.service';
import type { Certificate, UserRole } from '@/types/api';

/** Formats the issue date as "23 November 2026". */
function formatIssuedDate(issuedAt: string): string {
  return new Date(issuedAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** Empty-state action for the certificates list, by role. Students go to
 *  their learning page; admins manage courses; instructors see their own
 *  courses. Defaults to the student link when the role is unknown. */
function certificateEmptyStateAction(role: UserRole | undefined): ReactElement {
  if (role === 'admin') {
    return (
      <Link to="/admin/courses" className={buttonVariants()}>
        Manage Courses
      </Link>
    );
  }
  if (role === 'instructor') {
    return (
      <Link to="/my-courses" className={buttonVariants()}>
        Go to My Courses
      </Link>
    );
  }
  return (
    <Link to="/my-learning" className={buttonVariants()}>
      Go to My Learning
    </Link>
  );
}

function CertificateCard({ certificate }: { certificate: Certificate }): ReactElement {
  const [copied, setCopied] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const onDownload = async (): Promise<void> => {
    setDownloadError(null);
    try {
      const { blob, fileName } = await downloadCertificatePdf(certificate.certificateId);
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = fileName;
      anchor.click();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setDownloadError('The certificate could not be downloaded. Please try again.');
    }
  };

  const onCopyLink = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(certificate.verificationUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Card>
      <CardHeader className="space-y-2 pb-2">
        <div className="flex items-center gap-2">
          <Award className="size-5 text-primary" aria-hidden="true" />
          <CardTitle className="text-lg leading-snug">{certificate.course.title}</CardTitle>
        </div>
        <p className="text-sm text-muted-foreground">
          Issued {formatIssuedDate(certificate.issuedAt)} · {certificate.certificateId}
        </p>
      </CardHeader>
      <CardContent className="space-y-3 pt-2">
        <p className="text-sm">
          Awarded to <span className="font-semibold">{certificate.student.name}</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void onDownload()}>
            <Download className="mr-2 size-4" aria-hidden="true" />
            Download PDF
          </Button>
          <Button size="sm" variant="outline" onClick={() => void onCopyLink()}>
            {copied ? (
              <Check className="mr-2 size-4" aria-hidden="true" />
            ) : (
              <Copy className="mr-2 size-4" aria-hidden="true" />
            )}
            {copied ? 'Link copied' : 'Copy verification link'}
          </Button>
          <Link
            to={`/certificates/verify/${certificate.certificateId}`}
            className={buttonVariants({ size: 'sm', variant: 'ghost' })}
          >
            Verify
          </Link>
        </div>
        {downloadError !== null ? (
          <p className="text-sm text-destructive" role="alert">
            {downloadError}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

/**
 * Certificates — the student's earned certificates with real PDF
 * downloads and public verification links. An empty list is an honest
 * empty state: students are pointed at the learning page, while admins
 * and instructors (who never earn certificates) get a role-appropriate
 * link instead of being sent to the student-only My Learning page.
 */
export function CertificatesPage(): ReactElement {
  const { user } = useAuth();
  const certificatesQuery = useQuery({
    queryKey: ['certificates', 'my'],
    queryFn: () => listMyCertificates(),
    retry: false,
  });

  if (certificatesQuery.isPending) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Certificates</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Certificates you have earned, with verification links.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2" aria-label="Loading certificates">
          {[0, 1].map((skeletonIndex) => (
            <Skeleton key={skeletonIndex} className="h-44 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (certificatesQuery.isError || certificatesQuery.data === undefined) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Certificates</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Certificates you have earned, with verification links.
          </p>
        </div>
        <EmptyState
          icon={Award}
          title="Could not load your certificates"
          description="Something went wrong while loading your certificates. Please try again."
          action={
            <button
              type="button"
              className={buttonVariants()}
              onClick={() => certificatesQuery.refetch()}
            >
              Try again
            </button>
          }
        />
      </div>
    );
  }

  const certificates = certificatesQuery.data.certificates;
  const isStudent = user?.role === 'student';
  const emptyStateDescription = isStudent
    ? 'Complete a course to earn your first certificate. It appears here automatically, with a PDF and a public verification link.'
    : 'Certificates are earned by students when they complete a course. Admin and instructor accounts do not earn certificates.';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Certificates</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Certificates you have earned, with verification links.
        </p>
      </div>
      {certificates.length === 0 ? (
        <EmptyState
          icon={Award}
          title="No certificates yet"
          description={emptyStateDescription}
          action={certificateEmptyStateAction(user?.role)}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {certificates.map((certificate) => (
            <CertificateCard key={certificate.id} certificate={certificate} />
          ))}
        </div>
      )}
    </div>
  );
}
