import { useState, type ReactElement } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { ApiError } from '@/lib/api-client';
import { resetPassword } from '@/services/auth.service';
import { resetPasswordSchema, type ResetPasswordFormValues } from '@/schemas/auth';
import { Button, buttonVariants } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';

export function ResetPasswordPage(): ReactElement {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [formError, setFormError] = useState<string | null>(null);
  const [resetDone, setResetDone] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({ resolver: zodResolver(resetPasswordSchema) });

  if (token === null || token === '') {
    return (
      <div className="space-y-6 text-center">
        <div className="space-y-1.5">
          <h2 className="font-display text-2xl font-bold tracking-tight">Invalid reset link</h2>
          <p className="text-sm text-muted-foreground">
            This password reset link is missing its token. Open the link from your email again,
            or request a new reset link.
          </p>
        </div>
        <Link to="/auth/forgot-password" className={buttonVariants({ className: 'w-full' })}>
          Request a new link
        </Link>
      </div>
    );
  }

  const onSubmit = async (values: ResetPasswordFormValues): Promise<void> => {
    setFormError(null);
    try {
      await resetPassword(token, values.password, values.confirmPassword);
      setResetDone(true);
    } catch (error) {
      setFormError(
        error instanceof ApiError
          ? error.message
          : 'Something went wrong. Please try again.',
      );
    }
  };

  if (resetDone) {
    return (
      <div className="space-y-6 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <CheckCircle2 className="size-6" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-display text-2xl font-bold tracking-tight">Password reset</h2>
          <p className="text-sm text-muted-foreground">
            Your password has been changed and all other sessions were signed out.
            Sign in with your new password.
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
      <div className="space-y-1.5">
        <h2 className="font-display text-2xl font-bold tracking-tight">Choose a new password</h2>
        <p className="text-sm text-muted-foreground">
          Your new password must be at least 8 characters with a lowercase letter,
          an uppercase letter and a number.
        </p>
      </div>

      <form onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="space-y-4" noValidate>
        <FormField
          label="New password"
          type="password"
          autoComplete="new-password"
          placeholder="Your new password"
          error={errors.password?.message}
          {...register('password')}
        />
        <FormField
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          placeholder="Repeat your new password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />

        {formError !== null ? (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
            {formError}
          </p>
        ) : null}

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Resetting…' : 'Reset password'}
        </Button>
      </form>
    </div>
  );
}
