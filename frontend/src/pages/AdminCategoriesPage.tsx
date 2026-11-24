import { useState, type ReactElement } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { FolderTree } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField } from '@/components/ui/form-field';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api-client';
import { categoryFormSchema, type CategoryFormValues } from '@/schemas/course';
import {
  createCategory,
  deleteCategory,
  listAdminCategories,
  updateCategory,
} from '@/services/course.service';
import type { Category } from '@/types/api';

/**
 * Admin category management: create, rename and delete categories.
 * Deleting a category that courses use is refused by the backend (409)
 * and the error is shown here.
 */
export function AdminCategoriesPage(): ReactElement {
  const queryClient = useQueryClient();
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['categories', 'admin'],
    queryFn: listAdminCategories,
    retry: false,
  });

  const createForm = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: { name: '', description: '' },
  });

  const editForm = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: { name: '', description: '' },
  });

  const invalidateCategories = async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: ['categories'] });
  };

  const createMutation = useMutation({
    mutationFn: createCategory,
    onSuccess: async () => {
      createForm.reset();
      await invalidateCategories();
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not create the category');
    },
  });

  const updateMutation = useMutation({
    mutationFn: (values: CategoryFormValues) =>
      updateCategory(editingCategory?.id as string, values),
    onSuccess: async () => {
      setEditingCategory(null);
      await invalidateCategories();
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not update the category');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (categoryId: string) => deleteCategory(categoryId),
    onSuccess: async () => {
      setDeletingCategory(null);
      await invalidateCategories();
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not delete the category');
    },
  });

  const categories = categoriesQuery.data?.categories ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Categories</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage the categories instructors assign to their courses.
        </p>
      </div>

      {actionError !== null ? (
        <p role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm">
          {actionError}
        </p>
      ) : null}

      <form
        onSubmit={(event) => void createForm.handleSubmit((values) => createMutation.mutate(values))(event)}
        className="space-y-3 rounded-xl border bg-card p-4 shadow-sm"
        noValidate
      >
        <h3 className="font-semibold">New category</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField
            label="Name"
            placeholder="e.g. Data Science"
            {...createForm.register('name')}
            error={createForm.formState.errors.name?.message}
          />
          <FormField
            label="Description (optional)"
            placeholder="What this category covers"
            {...createForm.register('description')}
            error={createForm.formState.errors.description?.message}
          />
        </div>
        <Button type="submit" disabled={createMutation.isPending}>
          {createMutation.isPending ? 'Creating…' : 'Create category'}
        </Button>
      </form>

      {categoriesQuery.isPending ? (
        <div className="space-y-3" aria-label="Loading categories">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-16 w-full" />
          ))}
        </div>
      ) : categoriesQuery.isError ? (
        <EmptyState
          icon={FolderTree}
          title="Could not load categories"
          description="Something went wrong. Please try again."
          action={<Button onClick={() => void categoriesQuery.refetch()}>Retry</Button>}
        />
      ) : categories.length === 0 ? (
        <EmptyState
          icon={FolderTree}
          title="No categories yet"
          description="Create the first category above."
        />
      ) : (
        <ul className="space-y-3">
          {categories.map((category) => (
            <li
              key={category.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 shadow-sm"
            >
              {editingCategory?.id === category.id ? (
                <form
                  onSubmit={(event) =>
                    void editForm.handleSubmit((values) => updateMutation.mutate(values))(event)
                  }
                  className="flex w-full flex-wrap items-end gap-2"
                  noValidate
                >
                  <div className="min-w-40 flex-1">
                    <FormField
                      label="Name"
                      {...editForm.register('name')}
                      error={editForm.formState.errors.name?.message}
                    />
                  </div>
                  <div className="min-w-40 flex-1">
                    <FormField
                      label="Description (optional)"
                      {...editForm.register('description')}
                      error={editForm.formState.errors.description?.message}
                    />
                  </div>
                  <Button type="submit" size="sm" disabled={updateMutation.isPending}>
                    {updateMutation.isPending ? 'Saving…' : 'Save'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setEditingCategory(null)}
                  >
                    Cancel
                  </Button>
                </form>
              ) : (
                <>
                  <div>
                    <p className="font-semibold">{category.name}</p>
                    <p className="text-sm text-muted-foreground">
                      /{category.slug}
                      {category.description !== undefined && category.description !== ''
                        ? ` · ${category.description}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditingCategory(category);
                        editForm.reset({
                          name: category.name,
                          description: category.description ?? '',
                        });
                      }}
                    >
                      Rename
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => setDeletingCategory(category)}
                    >
                      Delete
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={deletingCategory !== null}
        title="Delete category"
        description={
          deletingCategory === null
            ? ''
            : `"${deletingCategory.name}" will be deleted. Categories that courses use cannot be deleted.`
        }
        confirmLabel="Delete category"
        destructive
        isPending={deleteMutation.isPending}
        onConfirm={() => {
          if (deletingCategory !== null) {
            deleteMutation.mutate(deletingCategory.id);
          }
        }}
        onCancel={() => setDeletingCategory(null)}
      />
    </div>
  );
}
