import { useEffect, useState, type ReactElement } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useAuth } from '@/features/auth/auth-context';
import { ApiError } from '@/lib/api-client';
import { changePassword, updateProfile } from '@/services/auth.service';
import {
  changePasswordSchema,
  updateProfileSchema,
  type ChangePasswordFormValues,
  type UpdateProfileFormValues,
} from '@/schemas/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Skeleton } from '@/components/ui/skeleton';

export function ProfilePage(): ReactElement {
  const { user } = useAuth();
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const profileForm = useForm<UpdateProfileFormValues>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: { name: '', bio: '', avatarUrl: '' },
  });
  const passwordForm = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
  });

  useEffect(() => {
    if (user !== null) {
      profileForm.reset({
        name: user.name,
        bio: user.bio ?? '',
        avatarUrl: user.avatarUrl ?? '',
      });
    }
  }, [user, profileForm]);

  if (user === null) {
    return (
      <div className="space-y-4" aria-label="Loading profile">
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const onProfileSubmit = async (values: UpdateProfileFormValues): Promise<void> => {
    setProfileMessage(null);
    setProfileError(null);
    try {
      await updateProfile({
        name: values.name,
        bio: values.bio === '' ? undefined : values.bio,
        avatarUrl: values.avatarUrl === '' ? undefined : values.avatarUrl,
      });
      setProfileMessage('Profile updated.');
    } catch (error) {
      setProfileError(
        error instanceof ApiError ? error.message : 'Something went wrong. Please try again.',
      );
    }
  };

  const onPasswordSubmit = async (values: ChangePasswordFormValues): Promise<void> => {
    setPasswordMessage(null);
    setPasswordError(null);
    try {
      await changePassword(values);
      passwordForm.reset();
      setPasswordMessage('Password changed. Your other sessions were signed out.');
    } catch (error) {
      setPasswordError(
        error instanceof ApiError ? error.message : 'Something went wrong. Please try again.',
      );
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Profile</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Signed in as {user.email} ({user.role}
          {user.emailVerified ? ', email verified' : ', email not verified'}).
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Your details</CardTitle>
          <CardDescription>Update the name, bio and avatar shown on your profile.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(event) => void profileForm.handleSubmit(onProfileSubmit)(event)}
            className="space-y-4"
            noValidate
          >
            <FormField
              label="Full name"
              autoComplete="name"
              error={profileForm.formState.errors.name?.message}
              {...profileForm.register('name')}
            />
            <FormField
              label="Bio"
              placeholder="A short introduction (optional)"
              error={profileForm.formState.errors.bio?.message}
              {...profileForm.register('bio')}
            />
            <FormField
              label="Avatar URL"
              type="url"
              placeholder="https://example.com/avatar.png (optional)"
              error={profileForm.formState.errors.avatarUrl?.message}
              {...profileForm.register('avatarUrl')}
            />
            {profileError !== null ? (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
                {profileError}
              </p>
            ) : null}
            {profileMessage !== null ? (
              <p role="status" className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm font-medium text-primary">
                {profileMessage}
              </p>
            ) : null}
            <Button type="submit" disabled={profileForm.formState.isSubmitting}>
              {profileForm.formState.isSubmitting ? 'Saving…' : 'Save profile'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
          <CardDescription>
            Changing your password signs out your other sessions. This session keeps working.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(event) => void passwordForm.handleSubmit(onPasswordSubmit)(event)}
            className="space-y-4"
            noValidate
          >
            <FormField
              label="Current password"
              type="password"
              autoComplete="current-password"
              error={passwordForm.formState.errors.currentPassword?.message}
              {...passwordForm.register('currentPassword')}
            />
            <FormField
              label="New password"
              type="password"
              autoComplete="new-password"
              error={passwordForm.formState.errors.password?.message}
              {...passwordForm.register('password')}
            />
            <FormField
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              error={passwordForm.formState.errors.confirmPassword?.message}
              {...passwordForm.register('confirmPassword')}
            />
            {passwordError !== null ? (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
                {passwordError}
              </p>
            ) : null}
            {passwordMessage !== null ? (
              <p role="status" className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm font-medium text-primary">
                {passwordMessage}
              </p>
            ) : null}
            <Button type="submit" disabled={passwordForm.formState.isSubmitting}>
              {passwordForm.formState.isSubmitting ? 'Changing…' : 'Change password'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
