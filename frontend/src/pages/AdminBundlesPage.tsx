import { useState, type ReactElement } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField } from '@/components/ui/form-field';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api-client';
import {
  createBundle,
  deleteBundle,
  listAdminBundles,
} from '@/services/bundle.service';
import { listAdminCourses } from '@/services/course.service';
import type { Bundle } from '@/types/api';

/** Formats a price: 0 shows as Free, otherwise a dollar amount. */
function formatPrice(price: number): string {
  return price === 0 ? 'Free' : `$${price}`;
}

/**
 * Admin bundle management: create a bundle from existing courses and
 * delete bundles. Deleting a bundle never revokes the per-course
 * enrollments students already gained from it.
 */
export function AdminBundlesPage(): ReactElement {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('0');
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [deletingBundle, setDeletingBundle] = useState<Bundle | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const bundlesQuery = useQuery({
    queryKey: ['admin', 'bundles'],
    queryFn: listAdminBundles,
    retry: false,
  });
  const coursesQuery = useQuery({
    queryKey: ['admin', 'courses', 'bundle-picker'],
    queryFn: () => listAdminCourses({ page: 1, limit: 50 }),
    retry: false,
  });

  const bundles = bundlesQuery.data?.bundles ?? [];
  const courses = coursesQuery.data?.courses ?? [];

  const toggleCourse = (courseId: string): void => {
    setSelectedCourseIds((current) =>
      current.includes(courseId)
        ? current.filter((selectedId) => selectedId !== courseId)
        : [...current, courseId],
    );
  };

  const createMutation = useMutation({
    mutationFn: () =>
      createBundle({
        name: name.trim(),
        description: description.trim(),
        courses: selectedCourseIds,
        price: Number(price),
      }),
    onSuccess: async () => {
      setName('');
      setDescription('');
      setPrice('0');
      setSelectedCourseIds([]);
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'bundles'] });
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not create the bundle');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (bundleId: string) => deleteBundle(bundleId),
    onSuccess: async () => {
      setDeletingBundle(null);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'bundles'] });
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not delete the bundle');
    },
  });

  const formValid =
    name.trim().length >= 3 &&
    description.trim().length >= 10 &&
    selectedCourseIds.length >= 2 &&
    Number(price) >= 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Course bundles</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Group courses into one bundle — enrolling in a bundle enrolls the student in every
          course inside it.
        </p>
      </div>

      {actionError !== null ? (
        <p role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm">
          {actionError}
        </p>
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (formValid) {
            createMutation.mutate();
          }
        }}
        className="space-y-3 rounded-xl border bg-card p-4 shadow-sm"
        noValidate
      >
        <h3 className="font-semibold">New bundle</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField
            label="Name"
            placeholder="e.g. Full-Stack Starter Pack"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <FormField
            label="Price"
            type="number"
            min="0"
            step="1"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            hint="0 means free"
          />
        </div>
        <FormField
          label="Description"
          placeholder="What the bundle covers"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <fieldset>
          <legend className="text-sm font-medium leading-none">
            Courses (pick at least two)
          </legend>
          {coursesQuery.isPending ? (
            <Skeleton className="mt-2 h-10 w-full" />
          ) : courses.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No courses exist yet.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {courses.map((course) => (
                <li key={course.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    id={`bundle-course-${course.id}`}
                    checked={selectedCourseIds.includes(course.id)}
                    onChange={() => toggleCourse(course.id)}
                    className="size-4 accent-primary"
                  />
                  <label htmlFor={`bundle-course-${course.id}`}>
                    {course.title} <span className="text-muted-foreground">({formatPrice(course.price)})</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
        <Button type="submit" disabled={!formValid || createMutation.isPending}>
          {createMutation.isPending ? 'Creating…' : 'Create bundle'}
        </Button>
      </form>

      {bundlesQuery.isPending ? (
        <div className="space-y-3" aria-label="Loading bundles">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-20 w-full" />
          ))}
        </div>
      ) : bundlesQuery.isError ? (
        <EmptyState
          icon={Package}
          title="Could not load bundles"
          description="Something went wrong. Please try again."
          action={<Button onClick={() => void bundlesQuery.refetch()}>Retry</Button>}
        />
      ) : bundles.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No bundles yet"
          description="Create your first bundle above — pick at least two courses."
        />
      ) : (
        <ul className="space-y-3">
          {bundles.map((bundle) => (
            <li
              key={bundle.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 shadow-sm"
            >
              <div>
                <p className="font-medium">{bundle.name}</p>
                <p className="text-sm text-muted-foreground">{bundle.description}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {bundle.courses.map((course) => course.title).join(' · ')} —{' '}
                  {formatPrice(bundle.price)} · {bundle.enrollmentCount} enrolled
                </p>
              </div>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setDeletingBundle(bundle)}
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={deletingBundle !== null}
        title="Delete this bundle?"
        description="Students who already enrolled keep their per-course access — only the bundle itself is removed."
        confirmLabel="Delete bundle"
        destructive
        isPending={deleteMutation.isPending}
        onConfirm={() => {
          if (deletingBundle !== null) {
            deleteMutation.mutate(deletingBundle.id);
          }
        }}
        onCancel={() => setDeletingBundle(null)}
      />
    </div>
  );
}
