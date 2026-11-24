import { Award, BadgeCheck, ShieldAlert } from 'lucide-react';
import type { ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { verifyCertificate } from '@/services/certificate.service';
import { ApiError } from '@/lib/api-client';

/** Formats the issue date as "23 November 2026". */
function formatIssuedDate(issuedAt: string): string {
  return new Date(issuedAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Public certificate verification — no sign-in required. Anyone with
 * the link (for example from a certificate's QR code) can check that a
 * certificate is real: the holder's name, the course and the issue
 * date, or a clear "could not be verified" result for unknown ids.
 */
export function CertificateVerifyPage(): ReactElement {
  const { certificateId } = useParams<{ certificateId: string }>();
  const verificationQuery = useQuery({
    queryKey: ['certificates', 'verify', certificateId],
    queryFn: () => verifyCertificate(certificateId ?? ''),
    retry: false,
    enabled: certificateId !== undefined && certificateId !== '',
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-lg space-y-6">
        <div className="text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-lg bg-brand-600 text-white">
            <Award className="size-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight">
            DF Learn
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">Certificate verification</p>
        </div>

        {verificationQuery.isPending ? (
          <Card aria-label="Loading verification">
            <CardContent className="space-y-3 pt-6">
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-2/3" />
            </CardContent>
          </Card>
        ) : verificationQuery.isError || verificationQuery.data === undefined ? (
          <Card>
            <CardHeader className="items-center text-center">
              <ShieldAlert className="size-10 text-destructive" aria-hidden="true" />
              <CardTitle>Certificate could not be verified</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-center">
              <p className="text-sm text-muted-foreground">
                {verificationQuery.error instanceof ApiError &&
                verificationQuery.error.code === 'NOT_FOUND'
                  ? 'No certificate exists with this id. Check the link or QR code and try again.'
                  : 'Something went wrong while checking this certificate. Please try again.'}
              </p>
              <p className="text-xs text-muted-foreground">
                Certificate ID: {certificateId ?? 'unknown'}
              </p>
              <Link to="/courses" className={buttonVariants({ variant: 'outline' })}>
                Browse courses
              </Link>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="items-center text-center">
              <BadgeCheck className="size-10 text-primary" aria-hidden="true" />
              <CardTitle>Certificate verified</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-center">
              <p className="text-lg font-semibold">
                {verificationQuery.data.verification.studentName}
              </p>
              <p className="text-sm text-muted-foreground">
                completed {verificationQuery.data.verification.courseTitle}
              </p>
              <p className="text-sm text-muted-foreground">
                Issued {formatIssuedDate(verificationQuery.data.verification.issuedAt)}
              </p>
              <p className="text-xs text-muted-foreground">
                Certificate ID: {verificationQuery.data.verification.certificateId}
              </p>
              <div className="pt-2">
                <Link to="/courses" className={buttonVariants({ variant: 'outline' })}>
                  Browse courses
                </Link>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
