import { useEffect, type ReactElement } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button, buttonVariants } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api-client';
import { courseFormSchema, type CourseFormValues } from '@/schemas/course';
import {
  createCourse,
  getCourse,
  listCategories,
  updateCourse,
  type CreateCourseInput,
} from '@/services/course.service';

/** One item per line in the textarea, converted to an array on submit. */
function linesToList(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

function listToLines(values: string[]): string {
  return values.join('\n');
}

const EMPTY_FORM: CourseFormValues = {
  title: '',
  description: '',
  thumbnailUrl: '',
  categoryId: '',
  difficulty: 'beginner',
  language: 'English',
  learningObjectives: [],
  prerequisites: [],
  tags: [],
  price: 0,
};

/**
 * Create / edit course form. Create mode (no id) starts empty; edit mode
 * loads the existing course and pre-fills the form. List fields are
 * one-per-line textareas, converted to arrays on submit.
 */
export function CourseFormPage(): ReactElement {
  const { courseId } = useParams<{ courseId: string }>();
  const isEditMode = courseId !== undefined;
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const categoriesQuery = useQuery({
    queryKey: ['categories', 'public'],
    queryFn: listCategories,
    retry: false,
  });

  const courseQuery = useQuery({
    queryKey: ['courses', 'detail', courseId],
    queryFn: () => getCourse(courseId as string),
    retry: false,
    enabled: isEditMode,
  });

  const form = useForm<CourseFormValues>({
    resolver: zodResolver(courseFormSchema),
    defaultValues: EMPTY_FORM,
  });

  useEffect(() => {
    const course = courseQuery.data?.course;
    if (course === undefined) {
      return;
    }
    form.reset({
      title: course.title,
      description: course.description,
      thumbnailUrl: course.thumbnailUrl ?? '',
      categoryId: course.category.id,
      difficulty: course.difficulty,
      language: course.language,
      learningObjectives: course.learningObjectives,
      prerequisites: course.prerequisites,
      tags: course.tags,
      price: course.price,
    });
  }, [courseQuery.data, form]);

  const saveMutation = useMutation({
    mutationFn: async (values: CourseFormValues) => {
      const input: CreateCourseInput = {
        title: values.title,
        description: values.description,
        thumbnailUrl: values.thumbnailUrl === '' ? undefined : values.thumbnailUrl,
        categoryId: values.categoryId,
        difficulty: values.difficulty,
        language: values.language,
        learningObjectives: values.learningObjectives,
        prerequisites: values.prerequisites,
        tags: values.tags,
        price: values.price,
      };
      if (isEditMode) {
        return updateCourse(courseId as string, input);
      }
      return createCourse(input);
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['courses'] });
      if (isEditMode) {
        navigate('/my-courses');
      } else {
        navigate(`/my-courses/${result.course.id}/curriculum`);
      }
    },
  });

  const onSubmit = (values: CourseFormValues): void => {
    saveMutation.mutate(values);
  };

  const formError =
    saveMutation.error instanceof ApiError ? saveMutation.error.message : null;
  const isLoading = isEditMode && courseQuery.isPending;

  if (isLoading) {
    return (
      <div className="space-y-4" aria-label="Loading course">
        <Skeleton className="h-9 w-1/2" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isEditMode && courseQuery.isError) {
    return (
      <div className="space-y-4">
        <h2 className="font-display text-2xl font-bold tracking-tight">Course not found</h2>
        <p className="text-sm text-muted-foreground">
          This course does not exist or you do not have permission to edit it.
        </p>
        <Link to="/my-courses" className={buttonVariants({ variant: 'outline' })}>
          Back to My Courses
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">
          {isEditMode ? 'Edit course' : 'Create a new course'}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {isEditMode
            ? 'Update the course details. The public URL slug only changes while the course is still a draft.'
            : 'New courses start as drafts. Add your curriculum after saving, then submit the course for review.'}
        </p>
      </div>

      {formError !== null ? (
        <p role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm">
          {formError}
        </p>
      ) : null}

      <form
        onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
        className="space-y-5"
        noValidate
      >
        <FormField
          label="Title"
          {...form.register('title')}
          error={form.formState.errors.title?.message}
        />

        <div className="space-y-1.5">
          <label htmlFor="course-description" className="text-sm font-medium leading-none">
            Description
          </label>
          <textarea
            id="course-description"
            rows={4}
            className="flex min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            {...form.register('description')}
            aria-invalid={form.formState.errors.description !== undefined}
          />
          {form.formState.errors.description?.message !== undefined ? (
            <p role="alert" className="text-xs font-medium text-destructive">
              {form.formState.errors.description.message}
            </p>
          ) : null}
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="course-category" className="text-sm font-medium leading-none">
              Category
            </label>
            <select
              id="course-category"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              {...form.register('categoryId')}
              aria-invalid={form.formState.errors.categoryId !== undefined}
            >
              <option value="">Choose a category</option>
              {(categoriesQuery.data?.categories ?? []).map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            {form.formState.errors.categoryId?.message !== undefined ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {form.formState.errors.categoryId.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="course-difficulty" className="text-sm font-medium leading-none">
              Difficulty
            </label>
            <select
              id="course-difficulty"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              {...form.register('difficulty')}
            >
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>

          <FormField
            label="Language"
            {...form.register('language')}
            error={form.formState.errors.language?.message}
          />

          <FormField
            label="Price (USD, 0 = free)"
            type="number"
            min={0}
            step={1}
            {...form.register('price', { valueAsNumber: true })}
            error={form.formState.errors.price?.message}
          />
        </div>

        <FormField
          label="Thumbnail URL (https, optional)"
          placeholder="https://cdn.example.com/course-cover.jpg"
          {...form.register('thumbnailUrl')}
          error={form.formState.errors.thumbnailUrl?.message}
        />

        <div className="space-y-1.5">
          <label
            htmlFor="course-objectives"
            className="text-sm font-medium leading-none"
          >
            Learning objectives (one per line)
          </label>
          <textarea
            id="course-objectives"
            rows={3}
            className="flex min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            value={listToLines(form.watch('learningObjectives'))}
            onChange={(event) =>
              form.setValue('learningObjectives', linesToList(event.target.value), {
                shouldValidate: true,
              })
            }
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="course-prerequisites"
            className="text-sm font-medium leading-none"
          >
            Prerequisites (one per line)
          </label>
          <textarea
            id="course-prerequisites"
            rows={2}
            className="flex min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            value={listToLines(form.watch('prerequisites'))}
            onChange={(event) =>
              form.setValue('prerequisites', linesToList(event.target.value), {
                shouldValidate: true,
              })
            }
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="course-tags" className="text-sm font-medium leading-none">
            Tags (one per line)
          </label>
          <textarea
            id="course-tags"
            rows={2}
            className="flex min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            value={listToLines(form.watch('tags'))}
            onChange={(event) =>
              form.setValue('tags', linesToList(event.target.value), { shouldValidate: true })
            }
          />
        </div>

        <div className="flex gap-2">
          <Button type="submit" disabled={saveMutation.isPending}>
            {saveMutation.isPending
              ? 'Saving…'
              : isEditMode
                ? 'Save changes'
                : 'Create course'}
          </Button>
          <Link to="/my-courses" className={buttonVariants({ variant: 'outline' })}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
