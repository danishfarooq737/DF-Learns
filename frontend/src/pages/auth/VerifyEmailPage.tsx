import { useEffect, useState, type ReactElement } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import { ApiError } from '@/lib/api-client';
import { resendVerificationEmail, verifyEmail } from '@/services/auth.service';
import { Button, buttonVariants } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Skeleton } from '@/components/ui/skeleton';

type VerificationState =
  | { status: 'missing-token' }
  | { status: 'verifying' }
  | { status: 'verified' }
  | { status: 'failed'; message: string };

export function VerifyEmailPage(): ReactElement {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [verificationState, setVerificationState] = useState<VerificationState>(
    token === null || token === '' ? { status: 'missing-token' } : { status: 'verifying' },
  );
  const [resendEmail, setResendEmail] = useState('');
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);

  useEffect(() => {
    if (token === null || token === '') {
      return;
    }
    let cancelled = false;
    void verifyEmail(token)
      .then(() => {
        if (!cancelled) {
          setVerificationState({ status: 'verified' });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setVerificationState({
            status: 'failed',
            message:
              error instanceof ApiError
                ? error.message
                : 'Email verification failed. Please try again.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const onResend = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (resendEmail.trim() === '') {
      return;
    }
    setIsResending(true);
    setResendMessage(null);
    try {
      await resendVerificationEmail(resendEmail.trim());
      setResendMessage('If this account exists and is not verified yet, a verification link has been sent to it.');
    } catch {
      setResendMessage('Something went wrong. Please try again.');
    } finally {
      setIsResending(false);
    }
  };

  if (verificationState.status === 'missing-token') {
    return (
      <div className="space-y-6 text-center">
        <div className="space-y-1.5">
          <h2 className="font-display text-2xl font-bold tracking-tight">Invalid verification link</h2>
          <p className="text-sm text-muted-foreground">
            This verification link is missing its token. Open the link from your email again,
            or sign in to request a new one.
          </p>
        </div>
        <Link to="/auth/sign-in" className={buttonVariants({ className: 'w-full' })}>
          Go to sign in
        </Link>
      </div>
    );
  }

  if (verificationState.status === 'verifying') {
    return (
      <div className="space-y-6" aria-label="Verifying your email">
        <Skeleton className="mx-auto size-12 rounded-full" />
        <Skeleton className="h-7 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
      </div>
    );
  }

  if (verificationState.status === 'verified') {
    return (
      <div className="space-y-6 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <CheckCircle2 className="size-6" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-display text-2xl font-bold tracking-tight">Email verified</h2>
          <p className="text-sm text-muted-foreground">
            Your email address is verified. You can now sign in and start learning.
          </p>
        </div>
        <Link to="/auth/sign-in" className={buttonVariants({ className: 'w-full' })}>
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-6 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <XCircle className="size-6" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-display text-2xl font-bold tracking-tight">Verification failed</h2>
          <p className="text-sm text-muted-foreground" role="alert">
            {verificationState.message}
          </p>
        </div>
      </div>

      <form onSubmit={(event) => void onResend(event)} className="space-y-4">
        <FormField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={resendEmail}
          onChange={(event) => setResendEmail(event.target.value)}
        />
        {resendMessage !== null ? (
          <p role="status" className="text-sm text-muted-foreground">
            {resendMessage}
          </p>
        ) : null}
        <Button type="submit" className="w-full" disabled={isResending || resendEmail.trim() === ''}>
          {isResending ? 'Sending…' : 'Send a new verification link'}
        </Button>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        <Link to="/auth/sign-in" className="font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
